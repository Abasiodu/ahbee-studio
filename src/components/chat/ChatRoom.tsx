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
import { VoiceCall } from "@/components/chat/VoiceCall";
import { showBrowserNotification } from "@/lib/browser-notifications";
import { NotificationSettings } from "@/components/chat/NotificationSettings";
import { useIsMobile } from "@/hooks/use-mobile";

type Tab = "calls" | "channels" | "messages" | "settings";

type ActiveCall = {
  id: string;
  scope: "room" | "dm";
  scopeId: string;
  channelId: string | null;
  conversationId: string | null;
  channelName: string | null;
  callerName: string;
  peerName: string;
  peerId?: string;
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
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);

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

    const channel = supabase.channel(`chat-notifications:${user.id}`);
    channel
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
        void showBrowserNotification("Ahbee AI", { body: title, icon: "/favicon.ico" });
      })
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "call_history",
      }, (payload: any) => {
        if (!active || payload.new.status === "ongoing") return;
        setActiveCall((current) => current?.id === payload.new.id ? null : current);
      })
      .subscribe();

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
    void channelId;
    void channelName;
    toast({ title: "Channel calls are paused", description: "The recovery build currently supports one-to-one calls only." });
    return;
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

      const { data: recipientCount, error: recipientsError } = await supabase.rpc("create_channel_call_recipients", { p_call_id: data.id });
      if (recipientsError) {
        console.error("[ChatRoom] Channel call recipients could not be created", { code: recipientsError.code });
        await supabase.from("call_history").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", data.id).eq("status", "ongoing");
        throw recipientsError;
      }
      console.info("[ChatRoom] Channel call recipients created", { count: recipientCount ?? 0 });
      if (!recipientCount) {
        await supabase.rpc("end_channel_voice_call", { p_call_id: data.id });
        throw new Error("There are no other eligible users to notify in this channel.");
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

      const callValues = {
        channel_id: null,
        direct_message_conversation_id: conversationId,
        caller_id: user.id,
        call_type: "voice",
        status: "ongoing",
        started_at: new Date().toISOString(),
        participants: participantIds,
      };
      let { data, error } = await supabase.from("call_history").insert(callValues).select().single();
      if (error?.code === "23505") {
        const { data: existingCall } = await supabase.from("call_history").select("id, started_at")
          .eq("direct_message_conversation_id", conversationId).eq("status", "ongoing").maybeSingle();
        const startedAt = existingCall?.started_at ? new Date(existingCall.started_at).getTime() : 0;
        if (existingCall && startedAt > 0 && Date.now() - startedAt >= 45_000) {
          const { data: expired, error: expireError } = await supabase.rpc("expire_dm_voice_call", { p_call_id: existingCall.id });
          if (!expireError && expired) {
            const retry = await supabase.from("call_history").insert(callValues).select().single();
            data = retry.data;
            error = retry.error;
          }
        }
      }
      if (error) throw error;
      if (!data) throw new Error("Could not start the call.");

      const { error: recipientError } = await supabase.from("call_recipients").insert({ call_id: data.id, user_id: participantId });
      if (recipientError) {
        await supabase.rpc("end_dm_voice_call", { p_call_id: data.id });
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
        peerId: participantId,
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
    caller_id: string;
  }) {
    if (!call.direct_message_conversation_id) {
      toast({ title: "Channel calls are paused", description: "The recovery build currently supports one-to-one calls only." });
      return;
    }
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
        peerId: call.caller_id, startedAt: call.started_at, launchMode: "incoming" });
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
                {tab === "channels" && room && <MessageList key={room} roomId={room} onJoinCall={() => {
                  toast({ title: "Channel calls are paused", description: "The recovery build currently supports one-to-one calls only." });
                  return;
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

      {/* Active call header bar */}
      {activeCall && (
        <div className="fixed bottom-4 right-4 z-50 w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-border bg-background p-3 shadow-xl">
          <VoiceCall scope={activeCall.scope} id={activeCall.scopeId} peerId={activeCall.peerId} callId={activeCall.id} channelName={activeCall.channelName} callTitle={activeCall.scope === "dm" ? `Direct call · ${activeCall.peerName}` : undefined} startedAt={activeCall.startedAt} launchMode={activeCall.launchMode} onHangup={() => setActiveCall(null)} />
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
                  const { error } = await supabase.rpc("end_channel_voice_call", { p_call_id: activeCall.id });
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
