import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/use-toast";
import { CallNotification } from "@/components/chat/CallNotification";
import { VoiceCall } from "@/components/chat/VoiceCall";
import { unlockRingtoneAudio, stopRingtone } from "@/lib/ringtone";

type IncomingCall = {
  id: string;
  channelId: string | null;
  conversationId: string | null;
  channelName: string | null;
  callerName: string;
  callerId: string;
  startedAt: string;
};

type ActiveCall = {
  id: string;
  scope: "room" | "dm";
  scopeId: string;
  channelName: string | null;
  callerName: string;
  peerName: string;
  startedAt: string;
};

export function IncomingCallManager() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const incomingRef = useRef<IncomingCall | null>(null);
  const activeRef = useRef<ActiveCall | null>(null);
  const pendingCallIds = useRef(new Set<string>());

  useEffect(() => {
    const unlock = () => { void unlockRingtoneAudio().catch(() => undefined); };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let mounted = true;
    pendingCallIds.current.clear();
    console.info("[IncomingCallManager] Listener starting for authenticated account");

    const clearIncoming = (callId: string) => {
      if (incomingRef.current?.id !== callId) return;
      incomingRef.current = null;
      setIncomingCall(null);
      stopRingtone();
    };

    const receiveCall = async (callId: string) => {
      const shortId = callId.slice(0, 8);
      if (pendingCallIds.current.has(callId) || incomingRef.current?.id === callId || activeRef.current?.id === callId) {
        console.info("[IncomingCallManager] Duplicate delivery suppressed", { call: shortId });
        return;
      }
      pendingCallIds.current.add(callId);
      try {
        const [{ data: call, error: callError }, { data: recipient, error: recipientError }] = await Promise.all([
          supabase.from("call_history").select("id, channel_id, direct_message_conversation_id, caller_id, started_at, status")
            .eq("id", callId).maybeSingle(),
          supabase.from("call_recipients").select("status").eq("call_id", callId).eq("user_id", user.id).maybeSingle(),
        ]);
        if (callError || recipientError) {
          console.warn("[IncomingCallManager] Call lookup failed", { call: shortId, callCode: callError?.code, recipientCode: recipientError?.code });
        }
        if (!mounted || !call || recipient?.status !== "ringing" || call.status !== "ongoing"
          || call.caller_id === user.id || (!call.channel_id && !call.direct_message_conversation_id)) {
          console.info("[IncomingCallManager] Call rejected before popup", {
            call: shortId,
            mounted,
            callReadable: Boolean(call),
            recipientStatus: recipient?.status ?? "missing",
            callStatus: call?.status ?? "missing",
            callerIsRecipient: call?.caller_id === user.id,
            validScope: Boolean(call?.channel_id || call?.direct_message_conversation_id),
          });
          return;
        }
        if (call.channel_id && Date.now() - new Date(call.started_at || Date.now()).getTime() > 45_000) {
          const { data: expired } = await supabase.rpc("expire_channel_voice_call", { p_call_id: call.id });
          if (expired) return;
        }

        const [{ data: roomData }, { data: callers }] = await Promise.all([
          call.channel_id
            ? supabase.from("chat_rooms").select("name").eq("id", call.channel_id).maybeSingle()
            : Promise.resolve({ data: null }),
          supabase.rpc("community_people", { ids: [call.caller_id], keyword: null }),
        ]);
        if (!mounted || incomingRef.current || activeRef.current) {
          console.info("[IncomingCallManager] Valid invitation not opened because another call is visible", {
            call: shortId,
            mounted,
            incomingVisible: Boolean(incomingRef.current),
            activeVisible: Boolean(activeRef.current),
          });
          return;
        }
        const caller = callers?.[0];
        const nextCall: IncomingCall = {
          id: call.id,
          channelId: call.channel_id,
          conversationId: call.direct_message_conversation_id,
          channelName: roomData?.name || null,
          callerName: caller?.full_name || caller?.username || "A chat participant",
          callerId: call.caller_id,
          startedAt: call.started_at || new Date().toISOString(),
        };
        incomingRef.current = nextCall;
        setIncomingCall(nextCall);
        console.info("[IncomingCallManager] Incoming popup queued", {
          call: shortId,
          scope: call.direct_message_conversation_id ? "dm" : "channel",
        });
      } finally {
        pendingCallIds.current.delete(callId);
      }
    };

    const reconcile = async () => {
      if (!mounted) return;
      const pageSize = 1000;
      let offset = 0;
      while (mounted) {
        const { data, error } = await supabase.from("call_recipients").select("call_id")
          .eq("user_id", user.id).eq("status", "ringing")
          .order("created_at", { ascending: false }).range(offset, offset + pageSize - 1);
        if (error) {
          console.warn("[IncomingCallManager] Reconciliation query failed", { code: error.code });
          break;
        }
        if (!data || !mounted) break;
        if (offset === 0) console.info("[IncomingCallManager] Reconciliation found ringing recipient rows", { count: data.length });
        data.forEach((row) => { void receiveCall(row.call_id); });
        if (data.length < pageSize) break;
        offset += pageSize;
      }
      const current = incomingRef.current;
      if (current) {
        const { data: call } = await supabase.from("call_history").select("status")
          .eq("id", current.id).maybeSingle();
        const { data: recipient } = await supabase.from("call_recipients").select("status")
          .eq("call_id", current.id).eq("user_id", user.id).maybeSingle();
        if (mounted && (call?.status !== "ongoing" || recipient?.status !== "ringing")) clearIncoming(current.id);
      }
    };

    const channel = supabase.channel(`chat-calls:${user.id}`);
    channel
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_recipients", filter: `user_id=eq.${user.id}` }, (payload: any) => {
        console.info("[IncomingCallManager] Recipient INSERT received", { call: String(payload.new.call_id).slice(0, 8) });
        void receiveCall(payload.new.call_id);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "call_recipients", filter: `user_id=eq.${user.id}` }, (payload: any) => {
        console.info("[IncomingCallManager] Recipient UPDATE received", {
          call: String(payload.new.call_id).slice(0, 8),
          status: payload.new.status,
        });
        if (payload.new.status !== "ringing") clearIncoming(payload.new.call_id);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "call_history" }, (payload: any) => {
        if (payload.new.status === "ongoing") return;
        if (incomingRef.current?.id === payload.new.id && !incomingRef.current.conversationId) {
          void supabase.from("call_recipients").update({ status: "missed", updated_at: new Date().toISOString() })
            .eq("call_id", payload.new.id).eq("user_id", user.id).eq("status", "ringing");
        }
        clearIncoming(payload.new.id);
        if (activeRef.current?.id === payload.new.id) {
          activeRef.current = null;
          setActiveCall(null);
        }
      })
      .subscribe((status) => {
        console.info("[IncomingCallManager] Realtime subscription status", { status });
        if (status === "SUBSCRIBED") void reconcile();
      });

    const retryTimer = window.setInterval(() => { void reconcile(); }, 3000);
    const onVisible = () => { if (document.visibilityState === "visible") void reconcile(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      mounted = false;
      window.clearInterval(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
      pendingCallIds.current.clear();
      incomingRef.current = null;
      activeRef.current = null;
      setIncomingCall(null);
      setActiveCall(null);
      stopRingtone();
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const setActive = (call: ActiveCall | null) => {
    activeRef.current = call;
    setActiveCall(call);
  };

  const clearCurrentIncoming = (callId: string) => {
    if (incomingRef.current?.id !== callId) return;
    incomingRef.current = null;
    setIncomingCall(null);
    stopRingtone();
  };

  const answer = async () => {
    const call = incomingRef.current;
    if (!call || !user?.id) return;
    stopRingtone();
    if (call.conversationId) {
      const { error } = await supabase.rpc("respond_to_dm_voice_call", { p_call_id: call.id, p_status: "answered" });
      if (error) {
        toast({ title: "Could not answer call", description: "This call may have ended.", variant: "destructive" });
        clearCurrentIncoming(call.id);
        return;
      }
    } else {
      const { data, error } = await supabase.from("call_recipients").update({ status: "answered", updated_at: new Date().toISOString() })
        .eq("call_id", call.id).eq("user_id", user.id).eq("status", "ringing").select("call_id").maybeSingle();
      if (error || !data) {
        toast({ title: "Could not answer call", description: "This call may have ended.", variant: "destructive" });
        clearCurrentIncoming(call.id);
        return;
      }
    }
    const active: ActiveCall = {
      id: call.id,
      scope: call.conversationId ? "dm" : "room",
      scopeId: call.conversationId || call.channelId || "",
      channelName: call.channelName,
      callerName: call.callerName,
      peerName: call.callerName,
      startedAt: call.startedAt,
    };
    clearCurrentIncoming(call.id);
    setActive(active);
  };

  const respond = async (status: "rejected" | "missed") => {
    const call = incomingRef.current;
    if (!call || !user?.id) return;
    stopRingtone();
    const response = call.conversationId
      ? await supabase.rpc("respond_to_dm_voice_call", { p_call_id: call.id, p_status: status })
      : await supabase.from("call_recipients").update({ status, updated_at: new Date().toISOString() })
        .eq("call_id", call.id).eq("user_id", user.id).eq("status", "ringing");
    if (response.error) toast({ title: status === "rejected" ? "Could not decline call" : "Could not dismiss call", description: "This call may have ended.", variant: "destructive" });
    clearCurrentIncoming(call.id);
  };

  return (
    <>
      {incomingCall && <CallNotification call={incomingCall} onAccept={() => { void answer(); }} onReject={() => { void respond("rejected"); }} onIgnore={() => { void respond("missed"); }} />}
      {activeCall && <div className="fixed bottom-4 right-4 z-[60] w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-border bg-background p-3 shadow-xl">
        <VoiceCall scope={activeCall.scope} id={activeCall.scopeId} callId={activeCall.id} channelName={activeCall.channelName} callTitle={activeCall.scope === "dm" ? `Direct call · ${activeCall.peerName}` : undefined} startedAt={activeCall.startedAt} launchMode="incoming" onHangup={() => setActive(null)} />
      </div>}
    </>
  );
}
