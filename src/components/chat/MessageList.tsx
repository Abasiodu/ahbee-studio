import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { supabase } from "@/lib/supabase";
import { blockUser, getVoiceNoteStoragePath, isChatAdmin, type ChatMessage } from "@/lib/chat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MessageItem } from "@/components/chat/MessageItem";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { ChannelShareDialog } from "@/components/chat/ChannelShareDialog";
import { Hash, Megaphone, Search, Share2, Users } from "lucide-react";

export function MessageList({ roomId }: { roomId: string }) {
  const { user } = useAuth();
  const { messages, loading, error, sendMessage, toggleReaction, loadMore, hasMore, refresh } = useChat(roomId);
  const [reply, setReply] = useState<ChatMessage>();
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const messageScroller = useRef<HTMLDivElement>(null);
  const channel = useQuery({ queryKey: ["community-channel-info", roomId, user?.id], queryFn: async () => {
    const [{ data }, admin] = await Promise.all([supabase.from("chat_rooms").select("*").eq("id", roomId).maybeSingle(), isChatAdmin()]);
    return { ...data, admin };
  } });
  const result = useQuery({ queryKey: ["community-search", roomId, user?.id, query], enabled: !!query, queryFn: async () => {
    const { data, error } = await supabase.from("chat_messages").select("*,profiles:community_person(username,avatar_url)")
      .eq("room_id", roomId).ilike("content", `%${query}%`).order("created_at", { ascending: false }).limit(50);
    if (error) throw error;
    return data.map((item) => ({ ...item, username: item.profiles?.username, avatar_url: item.profiles?.avatar_url, reaction_count: 0, user_reaction: null })) as ChatMessage[];
  } });
  const pinned = useQuery({ queryKey: ["community-pins", roomId, user?.id], queryFn: async () => {
    const { data, error } = await supabase.from("chat_messages").select("id,content,announcement").eq("room_id", roomId).eq("pinned", true).order("created_at", { ascending: false }).limit(10);
    if (error) throw error;
    return data;
  }, refetchInterval: 30000 });
  const shown = query ? result.data || [] : messages;
  const announcements = messages.filter((message) => message.announcement && !message.deleted_at);
  const latestAnnouncement = announcements[announcements.length - 1];

  useEffect(() => {
    if (query || !messageScroller.current) return;
    const el = messageScroller.current;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [messages.length, query]);

  async function blockMember(userId: string) {
    if (!window.confirm(channel.data?.admin ? "Block this member from Ahbee chat?" : "Block this member from sending you direct messages?")) return;
    setActionError("");
    try {
      if (channel.data?.admin) {
        const { error } = await supabase.rpc("admin_block_community_user", { target_user: userId });
        if (error) throw error;
        setActionError("Member blocked from Ahbee chat.");
      } else {
        await blockUser(userId);
        setActionError("Member blocked. They can no longer start or send you direct messages.");
      }
    } catch {
      setActionError("Could not block this member.");
    }
  }

  async function announce() {
    const text = window.prompt("Announcement for this channel")?.trim();
    if (!text || text.length > 4000) return;
    const { error } = await supabase.rpc("post_channel_announcement", { room: roomId, message_text: text });
    if (error) setActionError("Could not post the announcement."); else { refresh(); void pinned.refetch(); }
  }

  async function mutate(message: ChatMessage, deleting: boolean) {
    setActionError("");
    if (deleting && !window.confirm("Delete this message?")) return;
    const content = deleting ? null : window.prompt("Edit message", message.content)?.trim();
    if (!deleting && (!content || content.length > 4000)) return;
    const result = await supabase.from("chat_messages").update(deleting
      ? { content: "", image_url: null, file_url: null, file_type: null, file_size: null, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      : { content: content || "", updated_at: new Date().toISOString() })
      .eq("id", message.id).eq("room_id", roomId);
    if (result.error) { setActionError("Could not update this message."); return; }
    if (deleting && message.file_type === "audio/webm" && message.file_url) {
      const path = getVoiceNoteStoragePath(message.file_url);
      if (path) {
        const { error } = await supabase.storage.from("voice-notes").remove([path]);
        if (error) setActionError("Message deleted, but its voice note file could not be removed.");
      }
    }
    refresh();
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <header className="shrink-0 border-b border-border bg-card/70 px-3 py-3 sm:px-5 sm:py-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
            {channel.data?.image_url ? <img src={channel.data.image_url} alt="" className="size-full object-cover" /> : <Hash className="size-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="min-w-0 break-words text-base font-bold tracking-tight [overflow-wrap:anywhere] sm:text-lg">{channel.data?.name || "Channel"}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-500" />Community</span>
            </div>
            {channel.data?.description && <p className="mt-1 max-w-3xl break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere] sm:text-sm">{channel.data.description}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1"><Users className="size-3.5" /> Ahbee AI community</span><span>Messages stay in this channel</span></div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {channel.data?.admin && <Button variant="ghost" size="icon" className="size-9 rounded-xl" onClick={announce} aria-label="Post announcement" title="Post announcement"><Megaphone className="size-4" /></Button>}
            {channel.data?.admin && <Button variant="ghost" size="icon" className="size-9 rounded-xl" onClick={() => setShareDialogOpen(true)} aria-label="Share channel" title="Share channel"><Share2 className="size-4" /></Button>}
          </div>
        </div>
        <form className="mt-3 flex min-w-0 items-center gap-2" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); }}>
          <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-10 min-w-0 rounded-xl border-border bg-background pl-9 text-base sm:text-sm" aria-label="Search channel messages" placeholder="Search messages" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></div>
          <Button size="sm" className="h-10 rounded-xl px-3" aria-label="Search channel messages">Search</Button>
          {query && <Button size="sm" type="button" variant="ghost" className="h-10 rounded-xl px-3" onClick={() => { setQuery(""); setSearch(""); }}>Clear</Button>}
        </form>
        {latestAnnouncement && <div className="mt-3 flex min-w-0 items-start gap-2.5 rounded-2xl border border-primary/20 bg-primary/[0.06] px-3 py-2.5 text-sm">
          <Megaphone className="mt-0.5 size-4 shrink-0 text-primary" /><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">Latest announcement</p><p className="mt-0.5 break-words leading-snug [overflow-wrap:anywhere]">{latestAnnouncement.content}</p></div>
        </div>}
        {!!pinned.data?.length && <details className="mt-3 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm"><summary className="cursor-pointer font-medium">Pinned messages ({pinned.data.length})</summary><ul className="mt-2 space-y-2">{pinned.data.map((item) => <li className="break-words text-muted-foreground" key={item.id}>{item.announcement ? "Announcement: " : "Pinned message: "}{item.content || "Attachment"}</li>)}</ul></details>}
      </header>
      <div ref={messageScroller} className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain scroll-smooth px-3 py-4 sm:px-5">
        {loading && !messages.length && <p className="py-6 text-center text-sm text-muted-foreground">Loading messages…</p>}
        {!query && !loading && !messages.length && !error && <div className="mx-auto mt-8 max-w-sm rounded-3xl border border-dashed border-border bg-card/60 p-6 text-center"><div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Hash className="size-5" /></div><p className="font-semibold">A fresh start</p><p className="mt-1 text-sm text-muted-foreground">Say hello and start the conversation.</p></div>}
        {!query && hasMore && messages.length > 0 && <div className="flex justify-center"><Button size="sm" variant="outline" className="rounded-full" onClick={loadMore}>Load older messages</Button></div>}
        {query && result.isPending && <p className="text-sm text-muted-foreground">Searching…</p>}
        {query && result.isError && <p role="alert" className="text-sm text-destructive">Could not search this channel.</p>}
        {query && result.data?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No messages match this search.</p>}
        {shown.map((message) => <div className="space-y-1" key={message.id}>
          <MessageItem reportScope="room" isAdmin={Boolean(channel.data?.admin)} message={message} currentUserId={user?.id || ""} onReply={setReply}
            onReact={(item, emoji) => { void toggleReaction(item.id, emoji).then(() => refresh()); }} onEdit={(item) => void mutate(item, false)} onDelete={(item) => void mutate(item, true)} onBlockUser={(userId) => void blockMember(userId)} />
          {channel.data?.admin && <Button size="sm" variant="ghost" className="h-8 rounded-lg text-xs" onClick={async () => {
            const { error } = await supabase.rpc("set_chat_message_pin", { message: message.id, enabled: !message.pinned });
            if (error) setActionError("Could not update the pin."); else { refresh(); void pinned.refetch(); if (query) void result.refetch(); }
          }}>{message.pinned ? "Unpin" : "Pin message"}</Button>}
        </div>)}
      </div>
      {(error || actionError) && <p role="alert" className="shrink-0 px-4 py-2 text-sm text-destructive">{error || actionError}</p>}
      {channel.data?.member_posting === false && !channel.data?.admin ? <p className="shrink-0 border-t bg-muted/40 p-3 text-center text-sm text-muted-foreground">Only administrators can post here.</p> : <MessageComposer scope="room" id={roomId} reply={reply?.content} clearReply={() => setReply(undefined)} onSend={(text, image, file, mime, size, voiceUrl, voiceDuration) => sendMessage(text, reply?.id ?? null, image, file, mime, size, voiceUrl, voiceDuration)} />}
      {channel.data && <ChannelShareDialog open={shareDialogOpen} onOpenChange={setShareDialogOpen} room={channel.data} onSuccess={() => void refresh()} />}
    </div>
  );
}
