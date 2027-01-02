import { useEffect, useState } from "react";
import { ArrowLeft, Bell, MessageCircle } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { fetchNotifications, markNotificationRead, type Notification } from "@/lib/chat";
import { DiscussionBoard } from "@/components/chat/DiscussionBoard";
import { ChannelList } from "@/components/chat/ChannelList";
import { MessageList } from "@/components/chat/MessageList";
import { DirectMessageList } from "@/components/chat/DirectMessageList";
import { DirectMessageThread } from "@/components/chat/DirectMessageThread";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function ChatLayout() {
  const { user, profile, refreshProfile } = useAuth();
  const [tab, setTab] = useState<"channels" | "messages" | "discussions" | "notifications">("channels");
  const [room, setRoom] = useState<string | null>(null);
  const [conversation, setConversation] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    if (!user?.id || !profile?.username) return;
    let active = true;
    const load = () => fetchNotifications(50).then((rows) => { if (active) setNotifications(rows); }).catch(() => { if (active) setError("Could not load notifications."); });
    void load();
    const channel = supabase.channel(`chat-notifications:${user.id}`).on("postgres_changes", { schema: "public", table: "notifications", event: "*", filter: `user_id=eq.${user.id}` }, load).subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [user?.id, profile?.username]);

  if (!profile?.username) return <Card className="mx-auto mt-8 max-w-md"><CardHeader><CardTitle>Choose a community username</CardTitle></CardHeader><CardContent>
    <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      setSaving(true);
      setError("");
      const { error } = await supabase.from("profiles").update({ username: username.trim().toLowerCase() }).eq("id", user?.id);
      if (error) setError(error.code === "23505" ? "That username is taken." : "Could not save your username.");
      else await refreshProfile();
      setSaving(false);
    }}>
      <p className="text-sm text-muted-foreground">Other members see your username, not your email address.</p>
      <Label htmlFor="chat-username">Username</Label><Input id="chat-username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]{3,24}" required />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={saving}>Save username</Button>
    </form>
  </CardContent></Card>;

  const inThread = (tab === "channels" && room) || (tab === "messages" && conversation);
  const unread = notifications.filter((item) => !item.read).length;
  return <section className="space-y-4">
    <div><h1 className="text-3xl font-bold">Chat Room</h1><p className="mt-1 text-muted-foreground">Talk with the Ahbee AI community.</p></div>
    <nav className="flex flex-wrap gap-2" aria-label="Community navigation">
      <Button variant={tab === "channels" ? "default" : "outline"} onClick={() => { setTab("channels"); setRoom(null); }}><MessageCircle className="mr-1 size-4" /> Channels</Button>
      <Button variant={tab === "messages" ? "default" : "outline"} onClick={() => { setTab("messages"); setConversation(null); }}><MessageCircle className="mr-1 size-4" /> Direct messages</Button>
      <Button variant={tab === "discussions" ? "default" : "outline"} onClick={() => setTab("discussions")}>Discussions</Button>
      <Button variant={tab === "notifications" ? "default" : "outline"} onClick={() => setTab("notifications")}><Bell className="mr-1 size-4" /> Notifications{unread ? ` (${unread})` : ""}</Button>
    </nav>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="grid min-h-[32rem] overflow-hidden rounded-xl border lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)]">
      {tab === "discussions" && <DiscussionBoard />}
      {tab !== "notifications" && tab !== "discussions" && <aside className={`min-w-0 border-border lg:border-r ${inThread ? "hidden lg:block" : "block"}`}>
        {tab === "channels" ? <ChannelList selectedRoomId={room} onSelect={setRoom} /> : <DirectMessageList onSelect={setConversation} />}
      </aside>}
      {tab !== "discussions" && <div className={`min-w-0 ${tab === "notifications" ? "lg:col-span-2" : !inThread ? "hidden lg:block" : ""}`}>
        {inThread && <Button className="m-2 lg:hidden" size="sm" variant="ghost" onClick={() => tab === "channels" ? setRoom(null) : setConversation(null)}><ArrowLeft className="mr-1 size-4" /> Back</Button>}
        {tab === "channels" && room && <MessageList key={room} roomId={room} />}
        {tab === "messages" && conversation && <DirectMessageThread key={conversation} conversationId={conversation} />}
        {!inThread && tab !== "notifications" && <p className="p-8 text-muted-foreground">Choose a {tab === "channels" ? "channel" : "conversation"} to start chatting.</p>}
        {tab === "notifications" && <div className="divide-y p-3">{!notifications.length && <p className="p-4 text-muted-foreground">No notifications yet.</p>}{notifications.map((item) => <article key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div><p className={item.read ? "text-muted-foreground" : "font-semibold"}>{item.actor_username ? `@${item.actor_username} · ` : ""}{item.type.replace(/_/g, " ")}</p><time className="text-xs text-muted-foreground" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div>
          {!item.read && <Button size="sm" variant="outline" onClick={async () => { try { await markNotificationRead(item.id); setNotifications((rows) => rows.map((row) => row.id === item.id ? { ...row, read: true } : row)); } catch { setError("Could not mark this notification as read."); } }}>Mark as read</Button>}
        </article>)}</div>}
      </div>}
    </div>
  </section>;
}
