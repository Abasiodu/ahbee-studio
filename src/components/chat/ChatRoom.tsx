"use client";

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, MessageCircle, Settings, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { ChannelList } from "@/components/chat/ChannelList";
import { DirectMessageList } from "@/components/chat/DirectMessageList";
import { MessageList } from "@/components/chat/MessageList";
import { DirectMessageThread } from "@/components/chat/DirectMessageThread";
import { showBrowserNotification } from "@/lib/browser-notifications";
import { NotificationSettings } from "@/components/chat/NotificationSettings";
import { useIsMobile } from "@/hooks/use-mobile";

type Tab = "channels" | "messages" | "settings";

export function ChatRoom() {
  const { user, profile, profileLoading, profileReady, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<Tab>("channels");
  const [room, setRoom] = useState<string | null>(null);
  const [conversation, setConversation] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const chatViewportRef = useRef<HTMLElement>(null);
  const hasValidUsername = typeof profile?.username === "string" && /^[A-Za-z0-9_]{3,24}$/.test(profile.username);

  useEffect(() => {
    if (!isMobile) return;
    const viewport = window.visualViewport;
    const element = chatViewportRef.current;
    if (!viewport || !element) return;
    const previous = {
      position: element.style.position,
      top: element.style.top,
      left: element.style.left,
      width: element.style.width,
      height: element.style.height,
    };
    const syncViewport = () => {
      element.style.position = "fixed";
      element.style.top = `${viewport.offsetTop}px`;
      element.style.left = `${viewport.offsetLeft}px`;
      element.style.width = `${viewport.width}px`;
      element.style.height = `${viewport.height}px`;
    };
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
      element.style.position = previous.position;
      element.style.top = previous.top;
      element.style.left = previous.left;
      element.style.width = previous.width;
      element.style.height = previous.height;
    };
  }, [isMobile, hasValidUsername]);

  useEffect(() => {
    if (!user?.id || !hasValidUsername) return;
    const channel = supabase.channel(`chat-notifications:${user.id}`);
    channel.on("postgres_changes", {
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
    }).subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, hasValidUsername, toast]);

  if (!profileReady) {
    return <div className="grid min-h-[60dvh] place-items-center p-4"><Card className="w-full max-w-md"><CardHeader><CardTitle>{profileLoading ? "Loading your Ahbee AI profile…" : "Profile temporarily unavailable"}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{profileLoading ? "Your saved username is being checked." : "Your account profile could not be loaded. Your username has not been changed."}</p>{!profileLoading && <Button onClick={() => void refreshProfile()}>Try again</Button>}</CardContent></Card></div>;
  }
  if (!profile) {
    return <div className="grid min-h-[60dvh] place-items-center p-4"><Card className="w-full max-w-md"><CardHeader><CardTitle>Profile temporarily unavailable</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Your account profile could not be loaded. Your username has not been changed.</p><Button onClick={() => void refreshProfile()}>Try again</Button></CardContent></Card></div>;
  }

  if (!hasValidUsername) {
    return (
      <Card className="mx-auto mt-8 max-w-md">
        <CardHeader><CardTitle>Choose a community username</CardTitle></CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            const cleanUsername = username.trim().toLowerCase();
            if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) { setError("Use 3–24 letters, numbers, or underscores."); return; }
            setSaving(true);
            setError("");
            const { error: saveError } = await supabase.from("profiles")
              .update({ username: cleanUsername }).eq("id", user?.id);
            if (saveError) setError(saveError.code === "23505" ? "That username is taken." : "Could not save your username.");
            else await refreshProfile();
            setSaving(false);
          }}>
            <p className="text-sm text-muted-foreground">Other members see your username, not your email address.</p>
            <Label htmlFor="chat-username">Username</Label>
            <Input id="chat-username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]{3,24}" required />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button disabled={saving}>Save username</Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  const tabButton = (value: Tab, label: string, icon: React.ReactNode) => (
    <button type="button" onClick={() => setTab(value)} aria-current={tab === value ? "page" : undefined}
      className={`flex min-w-0 items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm transition-colors sm:px-3 ${tab === value ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
      {icon}<span>{label}</span>
    </button>
  );

  return (
    <section ref={chatViewportRef} className="flex h-dvh min-h-0 w-full min-w-0 flex-col bg-background lg:flex-row">
      {!isMobile && <aside className="flex w-full flex-shrink-0 flex-row border-b border-border bg-background/50 lg:w-52 lg:flex-col lg:border-b-0 lg:border-r">
        <nav className="flex w-full items-center justify-around gap-1 p-2 lg:flex-col lg:items-stretch lg:justify-start lg:gap-2 lg:pt-4" aria-label="Chat sections">
          <button type="button" onClick={() => navigate("/dashboard")} className="flex items-center gap-2 rounded-lg p-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><ArrowLeft className="size-4" />Back</button>
          {tabButton("channels", "Channels", <MessageCircle className="size-4" />)}
          {tabButton("messages", "Direct Messages", <Users className="size-4" />)}
          {tabButton("settings", "Settings", <Settings className="size-4" />)}
        </nav>
      </aside>}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {isMobile && <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-2 py-2 backdrop-blur">
          <div className="mb-2 flex items-center justify-between px-2"><h1 className="text-base font-bold">Ahbee AI Chat</h1><Button size="sm" variant="ghost" onClick={() => navigate("/dashboard")}><ArrowLeft className="mr-1 size-4" />Dashboard</Button></div>
          <nav aria-label="Chat sections" className="grid grid-cols-3 gap-1">
            {tabButton("channels", "Channels", <MessageCircle className="size-4" />)}
            {tabButton("messages", "Messages", <Users className="size-4" />)}
            {tabButton("settings", "Settings", <Settings className="size-4" />)}
          </nav>
        </header>}
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
          {tab === "channels" && <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
            <aside className={`${room ? "hidden" : "flex"} min-h-0 min-w-0 flex-col border-r border-border md:flex md:w-72 md:flex-shrink-0 lg:w-80`}>
              <div className="flex min-h-0 flex-1 flex-col space-y-2 p-3"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Channels</h2><ChannelList selectedRoomId={room} onSelect={setRoom} /></div>
            </aside>
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {room && <Button className="m-2 lg:hidden" size="sm" variant="ghost" onClick={() => setRoom(null)}><ArrowLeft className="mr-1 size-4" />Back</Button>}
              {room ? <MessageList key={room} roomId={room} /> : <p className="p-8 text-center text-muted-foreground">Choose a channel to start chatting.</p>}
            </div>
          </div>}
          {tab === "messages" && <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
            <aside className={`${conversation ? "hidden" : "flex"} min-h-0 min-w-0 flex-col border-r border-border md:flex md:w-72 md:flex-shrink-0 lg:w-80`}><div className="flex min-h-0 flex-1 flex-col space-y-2 p-3"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Direct Messages</h2><DirectMessageList onSelect={setConversation} /></div></aside>
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {conversation && <Button className="m-2 lg:hidden" size="sm" variant="ghost" onClick={() => setConversation(null)}><ArrowLeft className="mr-1 size-4" />Back</Button>}
              {conversation ? <DirectMessageThread key={conversation} conversationId={conversation} /> : <p className="p-8 text-center text-muted-foreground">Choose a conversation to start messaging.</p>}
            </div>
          </div>}
          {tab === "settings" && <div className="p-4 lg:p-6"><h1 className="mb-6 text-2xl font-bold">Notification Settings</h1><NotificationSettings /></div>}
        </div>
      </div>
    </section>
  );
}
