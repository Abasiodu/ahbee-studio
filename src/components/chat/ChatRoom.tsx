"use client";

import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Phone,
  MessageCircle,
  Users,
  Settings,
  Bell,
  ArrowLeft,
  PhoneOff,
  X,
  Loader2,
  Menu,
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
import { NotificationSettings } from "@/components/chat/NotificationSettings";
import { useIsMobile } from "@/hooks/use-mobile";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Tab = "calls" | "channels" | "messages" | "settings";

type IncomingCall = {
  id: string;
  channelId: string | null;
  channelName: string | null;
  callerName: string;
  callerId: string;
  startedAt: string;
};

type ActiveCall = {
  id: string;
  channelId: string | null;
  channelName: string | null;
  callerName: string;
  startedAt: string;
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
      className={`flex flex-col items-center gap-1 p-2 rounded-lg transition-colors ${
        active
          ? "bg-orange-500/10 text-orange-700"
          : "text-stone-500 hover:bg-stone-100 hover:text-stone-900"
      }`}
      aria-label={label}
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
  const [showSettings, setShowSettings] = useState(false);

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

    // Listen for incoming call signals via Supabase Realtime
    const channel = supabase.channel(`chat-calls:${user.id}`);
    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "call_history",
          filter: `status=eq.ongoing`,
        },
        (payload: any) => {
          const call = payload.new as any;
          if (call.caller_id === user.id) return; // own call
          if (active) {
            setIncomingCall({
              id: call.id,
              channelId: call.channel_id,
              channelName: null,
              callerName: "A chat participant",
              callerId: call.caller_id,
              startedAt: call.started_at,
            });
            toast({
              title: "Incoming voice call",
              description: "Someone is calling you.",
            });
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user?.id, profile?.username, toast]);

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

  const inThread =
    (tab === "channels" && room) || (tab === "messages" && conversation);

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

      // Notify channel members via notifications table
      const { data: members } = await supabase
        .from("chat_room_members")
        .select("user_id")
        .eq("room_id", channelId);

      if (members) {
        const notifications = members
          .filter((m: any) => m.user_id !== user.id)
          .map((m: any) => ({
            user_id: m.user_id,
            type: "voice_call",
            actor_id: user.id,
            entity_type: "channel",
            entity_id: channelId,
          }));

        if (notifications.length > 0) {
          await supabase.from("notifications").insert(notifications);
        }
      }

      setActiveCall({
        id: data.id,
        channelId,
        channelName,
        callerName: profile?.full_name || profile?.username || "You",
        startedAt: data.started_at,
      });
    } catch (err: any) {
      toast({
        title: "Could not start call",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  }

  return (
    <section className="flex flex-col h-full min-h-[calc(100vh-4rem)] bg-background">
      {/* Desktop: Left rail navigation */}
      {!isMobile && (
        <aside className="hidden lg:flex flex-col w-16 border-r border-border bg-background/50 flex-shrink-0">
          <div className="flex flex-col items-center gap-3 p-2 pt-4">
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
              label="Messages"
              active={tab === "messages"}
              onClick={() => { setTab("messages"); setConversation(null); }}
            />
            <Separator orientation="vertical" className="mx-1 my-2" />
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
          <header className="border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-20 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-foreground">Ahbee AI Chat</h1>
              <span className="text-xs text-muted-foreground">Community</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setTab("settings")}
                className="text-xs"
              >
                <Bell className="h-3 w-3 mr-1" /> Settings
              </Button>
            </div>
          </header>
        )}

        {/* Tab content */}
        <div className="flex-1 min-w-0 overflow-hidden">
          {tab === "calls" && (
            <div className="p-4 lg:p-6">
              <CallsSection
                isAdmin={isAdmin}
                onStartCall={startChannelCall}
              />
            </div>
          )}
          {tab === "channels" && (
            <div className="flex-1 min-w-0 overflow-hidden flex flex-col lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
              <aside className="min-w-0 border-r border-border flex flex-col">
                <div className="p-3 space-y-2">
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
                {tab === "channels" && room && <MessageList key={room} roomId={room} />}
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
                  <DirectMessageThread key={conversation} conversationId={conversation} />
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

      {/* Mobile: Bottom tab navigation */}
      {isMobile && (
        <nav className="border-t border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/80 px-3 py-2.5 flex-shrink-0">
          <div className="flex justify-around items-center">
            <BottomTab
              icon={<Phone className="h-4 w-4" />}
              label="Calls"
              active={tab === "calls"}
              onClick={() => setTab("calls")}
            />
            <BottomTab
              icon={<MessageCircle className="h-4 w-4" />}
              label="Channels"
              active={tab === "channels"}
              onClick={() => { setTab("channels"); setRoom(null); }}
            />
            <BottomTab
              icon={<Users className="h-4 w-4" />}
              label="Messages"
              active={tab === "messages"}
              onClick={() => { setTab("messages"); setConversation(null); }}
            />
            <BottomTab
              icon={<Settings className="h-4 w-4" />}
              label="Settings"
              active={tab === "settings"}
              onClick={() => setTab("settings")}
            />
          </div>
        </nav>
      )}

      {/* Incoming call notification overlay */}
      {incomingCall && (
        <CallNotification
          call={incomingCall}
          onAccept={async () => {
            setActiveCall(incomingCall);
            setIncomingCall(null);
          }}
          onReject={async () => {
            if (incomingCall.id) {
              await supabase
                .from("call_history")
                .update({ status: "rejected", ended_at: new Date().toISOString() })
                .eq("id", incomingCall.id);
            }
            setIncomingCall(null);
          }}
          onIgnore={() => setIncomingCall(null)}
        />
      )}

      {/* Active call header bar */}
      {activeCall && (
        <div className="sticky top-0 z-50 border-b border-border bg-orange-500/90 text-white px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="h-6 w-6 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
              <Phone className="h-3 w-3" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">
                Voice call{activeCall.channelName ? ` · #{activeCall.channelName}` : ""}
              </p>
              <p className="text-xs text-orange-100 truncate">
                With {activeCall.callerName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setActiveCall(null);
              }}
              className="text-white hover:bg-white/20"
            >
              <PhoneOff className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Settings panel (overlay) */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
          <div
            className={`absolute right-0 top-0 h-full ${isMobile ? "w-full" : "sm:w-96"} bg-background border-l border-border p-6 flex flex-col`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold">Notification Settings</h2>
              <Button size="sm" variant="ghost" onClick={() => setShowSettings(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <NotificationSettings />
          </div>
        </div>
      )}
    </section>
  );
}