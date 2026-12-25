"use client";

import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Phone,
  MessageCircle,
  Users,
  Settings,
  ArrowLeft,
  PhoneOff,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { isChatAdmin, type ChatRoom } from "@/lib/chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { ChannelList } from "@/components/chat/ChannelList";
import { DirectMessageList } from "@/components/chat/DirectMessageList";
import { MessageList } from "@/components/chat/MessageList";
import { DirectMessageThread } from "@/components/chat/DirectMessageThread";
import { CallsSection } from "@/components/chat/CallsSection";
import { CallNotification } from "@/components/chat/CallNotification";
import { VoiceCall } from "@/components/chat/VoiceCall";
import { NotificationSettings } from "@/components/chat/NotificationSettings";
import { unlockRingtoneAudio, stopRingtone } from "@/lib/ringtone";
import { useIsMobile } from "@/hooks/use-mobile";

type Tab = "calls" | "channels" | "messages" | "settings";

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
  channelId: string | null;
  conversationId: string | null;
  channelName: string | null;
  callerName: string;
  peerName: string;
  recipientId?: string;
  startedAt: string;
  launchMode: "outgoing" | "incoming";
};

function NavButton({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full flex-row items-center justify-start gap-3 rounded-lg px-3 py-2 transition-colors ${
        active
          ? "bg-orange-500/10 text-orange-700"
          : "text-stone-500 hover:bg-stone-100 hover:text-stone-900"
      }`}
      aria-label={label}
      aria-current={active ? "page" : undefined}
    >
      <span className="h-5 w-5">{icon}</span>
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  );
}

function BottomTab({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1 px-3 py-2 rounded-lg transition-colors ${
        active
          ? "bg-orange-500/10 text-orange-700"
          : "text-stone-500 hover:bg-stone-100 hover:text-stone-900"
      }`}
      aria-label={label}
    >
      <span className="h-4 w-4">{icon}</span>
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  );
}

export function ChatRoom() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<Tab>("channels");
  const [room, setRoom] = useState<string | null>(null);
  const [conversation, setConversation] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [username, setUsername] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);

  useEffect(() => {
    const unlock = () => { void unlockRingtoneAudio().catch(() => undefined); };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      stopRingtone();
    };
  }, []);

  useEffect(() => {
    if (!user?.id || !profile?.username) return;
    let active = true;
    const load = async () => {
      try {
        const admin = await isChatAdmin().catch(() => false);
        if (active) setIsAdmin(admin);
      } catch {
        if (active) setIsAdmin(false);
      }
    };
    void load();

    const receiveCall = async (callId: string) => {
      const { data: call } = await supabase.from("call_history")
        .select("id, channel_id, direct_message_conversation_id, caller_id, started_at, status")
        .eq("id", callId).maybeSingle();
      if (!active || !call || call.status !== "ongoing" || call.caller_id === user.id || (!call.channel_id && !call.direct_message_conversation_id)) return;
      const [{ data: roomData }, { data: callers }] = await Promise.all([
        call.channel_id
          ? supabase.from("chat_rooms").select("name").eq("id", call.channel_id).maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.rpc("community_people", { ids: [call.caller_id], keyword: null }),
      ]);
      const caller = callers?.[0];
      setIncomingCall({ id: call.id, channelId: call.channel_id, conversationId: call.direct_message_conversation_id,
        channelName: roomData?.name || null, callerName: caller?.full_name || caller?.username || "A chat participant",
        callerId: call.caller_id, startedAt: call.started_at || new Date().toISOString() });
    };
    const channel = supabase.channel(`chat-calls:${user.id}`);
    channel
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "call_recipients",
        filter: `user_id=eq.${user.id}`,
      }, (payload: any) => { void receiveCall(payload.new.call_id); })
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "call_recipients",
        filter: `user_id=eq.${user.id}`,
      }, (payload: any) => {
        if (payload.new.status === "ringing") return;
        stopRingtone();
        setIncomingCall((current) => current?.id === payload.new.call_id ? null : current);
      })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${user.id}`,
      }, (payload: any) => {
        const item = payload.new;
        const title = item.type === "direct_message" ? "New direct message" : item.type === "channel_message" || item.type === "reply" ? "New channel message" : null;
        if (!title) return;
        toast({ title, description: "You have a new message in Ahbee AI." });
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification("Ahbee AI", { body: title, icon: "/favicon.ico" });
        }
      })
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "call_history",
      }, async (payload: any) => {
        const ended = payload.new;
        if (!active || ended.status === "ongoing") return;
        stopRingtone();
        setIncomingCall((current) => current?.id === ended.id ? null : current);
        setActiveCall((current) => current?.id === ended.id ? null : current);
        await supabase.from("call_recipients").update({ status: "missed", updated_at: new Date().toISOString() })
          .eq("call_id", ended.id).eq("user_id", user.id).eq("status", "ringing");
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        void supabase.from("call_recipients").select("call_id").eq("user_id", user.id).eq("status", "ringing")
          .order("created_at", { ascending: false }).limit(1).then(({ data }) => {
            if (data?.[0]) void receiveCall(data[0].call_id);
          });
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user?.id, profile?.username, toast]);

  useEffect(() => {
    if (!activeCall || activeCall.scope !== "dm" || activeCall.launchMode !== "outgoing" || !activeCall.recipientId) return;
    const timer = window.setTimeout(() => {
      void supabase.rpc("expire_dm_voice_call", { p_call_id: activeCall.id });
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [activeCall?.id, activeCall?.launchMode, activeCall?.recipientId, activeCall?.scope]);

  // Username gate
  if (!profile?.username) {
    return (
      <Card className="mx-auto mt-8 max-w-md">
        <CardHeader>
          <CardTitle>Choose a community username</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              setSaving(true);
              setError("");
              const { error } = await supabase
                .from("profiles")
                .update({ username: username.trim().toLowerCase() })
                .eq("id", user?.id);
              if (error)
                setError(
                  error.code === "23505" ? "That username is taken." : "Could not save your username."
                );
              else await (window as any).location?.reload?.();
              setSaving(false);
            }}
          >
            <p className="text-sm text-muted-foreground">
              Other members see your username, not your email address.
            </p>
            <Label htmlFor="chat-username">Username</Label>
            <Input
              id="chat-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength={3}
              maxLength={24}
              pattern="[a-zA-Z0-9_]{3,24}"
              required
            />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button disabled={saving}>Save username</Button>
          </form>
        </CardContent>
      </Card>
    );
  }


  async function startChannelCall(channelId: string, channelName: string) {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase
        .from("call_history")
        .insert({
          channel_id: channelId,
          caller_id: user.id,
          call_type: "voice",
          status: "ongoing",
          started_at: new Date().toISOString(),
          participants: [user.id],
        })
        .select()
        .single();

      if (error) throw error;

      const { error: recipientsError } = await supabase.rpc("create_channel_call_recipients", { p_call_id: data.id });
      if (recipientsError) {
        await supabase.from("call_history").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", data.id).eq("status", "ongoing");
        throw recipientsError;
      }

      setActiveCall({
        id: data.id,
        scope: "room",
        scopeId: channelId,
        channelId,
        conversationId: null,
        channelName,
        callerName: profile?.full_name || profile?.username || "You",
        peerName: channelName,
        startedAt: data.started_at,
        launchMode: "outgoing",
      });
    } catch (err: any) {
      toast({
        title: "Could not start call",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  }

  async function startDMCall(conversationId: string, participantId: string, participantName: string) {
    if (!user?.id) return;
    try {
      const { data: memberRows, error: membersError } = await supabase.from("direct_message_participants")
        .select("user_id").eq("conversation_id", conversationId);
      if (membersError) throw membersError;
      const participantIds = [...new Set((memberRows || []).map((row) => row.user_id))];
      if (participantIds.length !== 2 || !participantIds.includes(user.id) || !participantIds.includes(participantId)) {
        throw new Error("This conversation is unavailable.");
      }

      const { data, error } = await supabase.from("call_history").insert({
        channel_id: null,
        direct_message_conversation_id: conversationId,
        caller_id: user.id,
        call_type: "voice",
        status: "ongoing",
        started_at: new Date().toISOString(),
        participants: participantIds,
      }).select().single();
      if (error) throw error;

      const { error: recipientError } = await supabase.from("call_recipients").insert({ call_id: data.id, user_id: participantId });
      if (recipientError) {
        await supabase.from("call_history").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", data.id).eq("status", "ongoing");
        throw recipientError;
      }

      setActiveCall({
        id: data.id,
        scope: "dm",
        scopeId: conversationId,
        channelId: null,
        conversationId,
        channelName: null,
        callerName: profile?.full_name || profile?.username || "You",
        peerName: participantName,
        recipientId: participantId,
        startedAt: data.started_at || new Date().toISOString(),
        launchMode: "outgoing",
      });
    } catch (err: any) {
      toast({ title: "Could not start call", description: err?.message || "Please try again.", variant: "destructive" });
    }
  }

  async function joinExistingCall(call: {
    id: string;
    channel_id: string | null;
    direct_message_conversation_id: string | null;
    started_at: string;
    channel_name: string | null;
    caller_username: string | null;
  }) {
    if (call.direct_message_conversation_id) {
      const { data: recipient } = await supabase.from("call_recipients").select("status")
        .eq("call_id", call.id).eq("user_id", user?.id).maybeSingle();
      if (recipient?.status === "ringing") {
        const { error } = await supabase.rpc("respond_to_dm_voice_call", { p_call_id: call.id, p_status: "answered" });
        if (error) {
          toast({ title: "This call is no longer available", variant: "destructive" });
          return;
        }
      }
      setActiveCall({ id: call.id, scope: "dm", scopeId: call.direct_message_conversation_id, channelId: null,
        conversationId: call.direct_message_conversation_id, channelName: null,
        callerName: call.caller_username || "Chat participant", peerName: call.caller_username || "Chat participant",
        startedAt: call.started_at, launchMode: "incoming" });
      return;
    }
    if (!call.channel_id) return;
    const { error } = await supabase.from("call_recipients").update({ status: "answered", updated_at: new Date().toISOString() })
      .eq("call_id", call.id).eq("user_id", user?.id).eq("status", "ringing");
    if (error) {
      toast({ title: "This call is no longer available", variant: "destructive" });
      return;
    }
    setActiveCall({ id: call.id, scope: "room", scopeId: call.channel_id, channelId: call.channel_id,
      conversationId: null, channelName: call.channel_name, callerName: call.caller_username || "Channel member",
      peerName: call.channel_name || "Channel members", startedAt: call.started_at, launchMode: "incoming" });
  }

  return (
    <section className="flex h-full min-h-[calc(100vh-4rem)] flex-col bg-background lg:flex-row">
      {!isMobile && (
        <aside className="flex w-full flex-row flex-shrink-0 border-b border-border bg-background/50 lg:w-48 lg:flex-col lg:border-b-0 lg:border-r">
          <div className="flex w-full flex-row items-center justify-around gap-1 p-2 lg:flex-col lg:items-stretch lg:justify-start lg:gap-2 lg:pt-4">
            <button onClick={() => navigate("/dashboard")} aria-label="Back to dashboard" title="Back to dashboard" className="flex flex-col items-center gap-1 rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900">
              <ArrowLeft className="size-4" /><span className="text-[10px] font-medium">Back</span>
            </button>
            <NavButton
              icon={<Phone className="h-4 w-4" />}
              label="Calls"
              active={tab === "calls"}
              onClick={() => setTab("calls")}
            />
            <NavButton
              icon={<MessageCircle className="h-4 w-4" />}
              label="Channels"
              active={tab === "channels"}
              onClick={() => { setTab("channels"); setRoom(null); }}
            />
            <NavButton
              icon={<Users className="h-4 w-4" />}
              label="Direct Messages"
              active={tab === "messages"}
              onClick={() => { setTab("messages"); setConversation(null); }}
            />
            <NavButton
              icon={<Settings className="h-4 w-4" />}
              label="Settings"
              active={tab === "settings"}
              onClick={() => setTab("settings")}
            />
          </div>
        </aside>
      )}

      {/* Main content area */}
      <div className="flex-1 min-w-0 overflow-hidden relative flex flex-col">
        {/* Mobile: Top header */}
        {isMobile && (
          <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-2 py-2 backdrop-blur">
            <div className="mb-2 flex items-center justify-between px-2">
              <h1 className="text-base font-bold text-foreground">Ahbee AI Chat</h1>
              <Button size="sm" variant="ghost" className="h-8" onClick={() => navigate("/dashboard")}>
                <ArrowLeft className="mr-1 size-4" /> Dashboard
              </Button>
            </div>
            <nav aria-label="Chat sections" className="grid grid-cols-4 gap-1">
              <BottomTab icon={<Phone className="h-4 w-4" />} label="Calls" active={tab === "calls"} onClick={() => setTab("calls")} />
              <BottomTab icon={<MessageCircle className="h-4 w-4" />} label="Channels" active={tab === "channels"} onClick={() => { setTab("channels"); setRoom(null); }} />
              <BottomTab icon={<Users className="h-4 w-4" />} label="Direct Messages" active={tab === "messages"} onClick={() => { setTab("messages"); setConversation(null); }} />
              <BottomTab icon={<Settings className="h-4 w-4" />} label="Settings" active={tab === "settings"} onClick={() => setTab("settings")} />
            </nav>
          </header>
        )}

        {/* Tab content */}
        <div className="flex-1 min-w-0 overflow-hidden">
          {tab === "calls" && (
            <div className="p-4 lg:p-6">
              <CallsSection
                isAdmin={isAdmin}
                onStartCall={startChannelCall}
                onJoinCall={(call) => { void joinExistingCall(call); }}
              />
            </div>
          )}
          {tab === "channels" && (
            <div className="flex min-h-0 flex-1 min-w-0 overflow-hidden flex-col md:flex-row">
              <aside className={`${room ? "hidden" : "flex"} min-h-0 min-w-0 flex-col border-r border-border md:flex md:w-72 md:flex-shrink-0 lg:w-80`}>
                <div className="flex min-h-0 flex-1 flex-col space-y-2 p-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Channels
                  </h2>
                  <ChannelList selectedRoomId={room} onSelect={setRoom} />
                </div>
              </aside>
              <div className="flex-1 min-w-0 overflow-hidden flex flex-col">
                {room && (
                  <Button
                    className="m-2 lg:hidden"
                    size="sm"
                    variant="ghost"
                    onClick={() => setRoom(null)}
                  >
                    <ArrowLeft className="mr-1 size-4" /> Back
                  </Button>
                )}
                {tab === "channels" && room && <MessageList key={room} roomId={room} onJoinCall={(call) => {
                  void supabase.from("call_recipients").update({ status: "answered", updated_at: new Date().toISOString() })
                    .eq("call_id", call.id).eq("user_id", user?.id).eq("status", "ringing").then(({ error }) => {
                      if (error) {
                        toast({ title: "This call is no longer available", variant: "destructive" });
                        return;
                      }
                      setActiveCall({ id: call.id, scope: "room", scopeId: room, channelId: room, conversationId: null, channelName: call.channel_name || "Channel", callerName: "Channel member", peerName: call.channel_name || "Channel members", startedAt: call.started_at, launchMode: "incoming" });
                    });
                }} />}
                {!room && (
                  <p className="p-8 text-muted-foreground text-center">
                    Choose a channel to start chatting.
                  </p>
                )}
              </div>
            </div>
          )}
          {tab === "messages" && (
            <div className="flex-1 min-w-0 overflow-hidden flex flex-col lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
              <aside className="min-w-0 border-r border-border flex flex-col">
                <div className="p-3 space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Direct Messages
                  </h2>
                  <DirectMessageList onSelect={setConversation} />
                </div>
              </aside>
              <div className="flex-1 min-w-0 overflow-hidden flex flex-col">
                {conversation && (
                  <Button
                    className="m-2 lg:hidden"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConversation(null)}
                  >
                    <ArrowLeft className="mr-1 size-4" /> Back
                  </Button>
                )}
                {tab === "messages" && conversation && (
                  <DirectMessageThread key={conversation} conversationId={conversation} onStartVoiceCall={startDMCall} />
                )}
                {!conversation && (
                  <p className="p-8 text-muted-foreground text-center">
                    Choose a conversation to start messaging.
                  </p>
                )}
              </div>
            </div>
          )}
          {tab === "settings" && (
            <div className="p-4 lg:p-6">
              <h1 className="text-2xl font-bold mb-6">Notification Settings</h1>
              <NotificationSettings />
            </div>
          )}
        </div>
      </div>


      {/* Incoming call notification overlay */}
      {incomingCall && (
        <CallNotification
          call={incomingCall}
          onAccept={async () => {
            stopRingtone();
            const response = incomingCall.conversationId
              ? await supabase.rpc("respond_to_dm_voice_call", { p_call_id: incomingCall.id, p_status: "answered" })
              : await supabase.from("call_recipients").update({ status: "answered", updated_at: new Date().toISOString() }).eq("call_id", incomingCall.id).eq("user_id", user?.id);
            if (response.error) {
              toast({ title: "Could not answer call", description: "This call may have ended.", variant: "destructive" });
              setIncomingCall(null);
              return;
            }
            const scope = incomingCall.conversationId ? "dm" : "room";
            const scopeId = incomingCall.conversationId || incomingCall.channelId || "";
            setActiveCall({ ...incomingCall, scope, scopeId, peerName: incomingCall.callerName, launchMode: "incoming" });
            setIncomingCall(null);
          }}
          onReject={async () => {
            stopRingtone();
            if (incomingCall.conversationId) {
              await supabase.rpc("respond_to_dm_voice_call", { p_call_id: incomingCall.id, p_status: "rejected" });
            } else {
              await supabase.from("call_recipients").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("call_id", incomingCall.id).eq("user_id", user?.id);
            }
            setIncomingCall(null);
          }}
          onIgnore={async () => {
            stopRingtone();
            if (incomingCall.conversationId) {
              await supabase.rpc("respond_to_dm_voice_call", { p_call_id: incomingCall.id, p_status: "missed" });
            } else {
              await supabase.from("call_recipients").update({ status: "missed", updated_at: new Date().toISOString() }).eq("call_id", incomingCall.id).eq("user_id", user?.id);
            }
            setIncomingCall(null);
          }}
        />
      )}

      {/* Active call header bar */}
      {activeCall && (
        <div className="fixed bottom-4 right-4 z-50 w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-border bg-background p-3 shadow-xl">
          <VoiceCall scope={activeCall.scope} id={activeCall.scopeId} callId={activeCall.id} channelName={activeCall.channelName} callTitle={activeCall.scope === "dm" ? `Direct call · ${activeCall.peerName}` : undefined} startedAt={activeCall.startedAt} launchMode={activeCall.launchMode} />
        </div>
      )}
      {activeCall && (
        <div className="sticky top-0 z-50 border-b border-border bg-orange-500/90 text-white px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="h-6 w-6 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
              <Phone className="h-3 w-3" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">
                {activeCall.scope === "dm" ? "Direct voice call" : `Voice call · #${activeCall.channelName || "Channel"}`}
              </p>
              <p className="text-xs text-orange-100 truncate">
                With {activeCall.peerName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                if (activeCall.scope === "dm") {
                  const { error } = await supabase.rpc("end_dm_voice_call", { p_call_id: activeCall.id });
                  if (error) {
                    toast({ title: "Could not end the call", variant: "destructive" });
                    return;
                  }
                } else if (isAdmin) {
                  const { error } = await supabase.from("call_history").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", activeCall.id);
                  if (error) {
                    toast({ title: "Could not end the call", variant: "destructive" });
                    return;
                  }
                }
                setActiveCall(null);
              }}
              aria-label={activeCall.scope === "dm" || isAdmin ? "End call" : "Leave call"}
              className="text-white hover:bg-white/20"
            >
              <PhoneOff className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

    </section>
  );
}