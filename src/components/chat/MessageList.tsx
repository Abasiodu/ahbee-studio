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
import { AdminChannelDialog } from "@/components/chat/AdminChannelDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ArrowDown, ArrowLeft, Megaphone, MoreHorizontal, Pencil, Search, Share2, Users } from "lucide-react";

function channelInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "A";
}

function dateLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { month: "long", day: "numeric", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export function MessageList({ roomId, onBack }: { roomId: string; onBack?: () => void }) {
  const { user } = useAuth();
  const { messages, loading, error, sendMessage, toggleReaction, loadMore, loadMessage, hasMore, refresh } = useChat(roomId);
  const [reply, setReply] = useState<ChatMessage>();
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [showBottom, setShowBottom] = useState(false);
  const [jumpTarget, setJumpTarget] = useState<string | null>(null);
  const messageScroller = useRef<HTMLDivElement>(null);
  const initialScrollDone = useRef(false);
  const channel = useQuery({ queryKey: ["community-channel-info", roomId, user?.id], refetchInterval: 15_000, queryFn: async () => {
    const [{ data }, admin] = await Promise.all([supabase.from("chat_rooms").select("*").eq("id", roomId).maybeSingle(), isChatAdmin()]);
    const { data: memberCount, error: memberCountError } = await supabase.rpc("get_chat_room_member_count", { p_room_id: roomId });
    return { ...data, admin, followerCount: memberCountError ? null : memberCount };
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
  } });
  const shown = query ? result.data || [] : messages;

  function updateScrollState() {
    const el = messageScroller.current;
    if (el) setShowBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 180);
  }

  useEffect(() => {
    if (query || !messageScroller.current || !messages.length) return;
    const el = messageScroller.current;
    if (!initialScrollDone.current) {
      initialScrollDone.current = true;
      el.scrollTop = el.scrollHeight;
    } else if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
    updateScrollState();
  }, [messages.length, query]);

  async function loadOlder() {
    const el = messageScroller.current;
    const previousHeight = el?.scrollHeight ?? 0;
    await loadMore();
    requestAnimationFrame(() => {
      if (!el) return;
      el.scrollTop += el.scrollHeight - previousHeight;
    });
  }

  useEffect(() => {
    if (!jumpTarget || query || !messages.some((message) => message.id === jumpTarget)) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(`channel-post-${jumpTarget}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      setJumpTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [jumpTarget, messages, query]);

  async function jumpToMessage(messageId: string) {
    setJumpTarget(messageId);
    if (query) setQuery("");
    try { await loadMessage(messageId); }
    catch { setActionError("Could not load the pinned post."); setJumpTarget(null); }
  }

  async function sharePost(message: ChatMessage) {
    const text = `${message.username ? `@${message.username}: ` : ""}${message.content}`;
    try {
      if (navigator.share) await navigator.share({ title: channel.data?.name || "Ahbee AI channel", text });
      else {
        await navigator.clipboard.writeText(text);
        setActionError("Post text copied to clipboard.");
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name === "AbortError") return;
      setActionError("Could not share this post.");
    }
  }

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
    } catch { setActionError("Could not block this member."); }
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
      : { content: content || "", updated_at: new Date().toISOString() }).eq("id", message.id).eq("room_id", roomId);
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
    <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <header className="z-20 shrink-0 border-b border-border bg-background/95 px-3 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && <Button variant="ghost" size="icon" className="size-9 shrink-0 rounded-xl" onClick={onBack} aria-label="Back to channels"><ArrowLeft className="size-4" /></Button>}
          <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-xs font-bold text-primary ring-1 ring-primary/15">
            {channel.data?.image_url ? <img src={channel.data.image_url} alt="" className="size-full object-cover" /> : channelInitials(channel.data?.name || "Channel")}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-sm font-bold tracking-tight [overflow-wrap:anywhere] sm:text-base">{channel.data?.name || "Channel"}</h2>
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1"><Users className="size-3.5" />{channel.data?.followerCount == null ? "Members" : `${channel.data.followerCount} ${channel.data.followerCount === 1 ? "member" : "members"}`}</span>{channel.data?.description && <span className="hidden truncate sm:inline">· {channel.data.description}</span>}</p>
          </div>
          {channel.data?.admin && <Button variant="ghost" size="icon" className="size-9 shrink-0 rounded-xl" onClick={announce} aria-label="Post announcement" title="Post announcement"><Megaphone className="size-4" /></Button>}
          {channel.data?.admin && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-9 shrink-0 rounded-xl" aria-label="Channel options"><MoreHorizontal className="size-5" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => setShareDialogOpen(true)}><Share2 className="mr-2 size-4" />Share channel link</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditDialogOpen(true)}><Pencil className="mr-2 size-4" />Manage channel</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>}
        </div>
        <form className="mt-2.5 flex min-w-0 items-center gap-2" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); }}>
          <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-9 min-w-0 rounded-xl border-border bg-card pl-9 text-base sm:text-sm" aria-label="Search channel messages" placeholder="Search messages" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></div>
          <Button size="sm" className="h-9 rounded-xl px-3">Search</Button>
          {query && <Button size="sm" type="button" variant="ghost" className="h-9 rounded-xl px-2" onClick={() => { setQuery(""); setSearch(""); }}>Clear</Button>}
        </form>
      </header>
      {pinned.data?.[0] && <button type="button" onClick={() => jumpToMessage(pinned.data[0].id)} className="z-10 flex min-w-0 shrink-0 items-center gap-2 border-b border-primary/15 bg-primary/[0.07] px-3 py-2 text-left text-xs hover:bg-primary/[0.11] sm:px-5">
        <Megaphone className="size-4 shrink-0 text-primary" /><span className="shrink-0 font-semibold text-primary">Pinned</span><span className="min-w-0 flex-1 truncate text-foreground">{pinned.data[0].content || "Pinned attachment"}</span><span className="shrink-0 text-muted-foreground">View</span>
      </button>}
      <div ref={messageScroller} onScroll={updateScrollState} className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain scroll-smooth px-3 py-4 sm:px-5">
        {loading && !messages.length && <p className="py-6 text-center text-sm text-muted-foreground">Loading messages…</p>}
        {!query && !loading && !messages.length && !error && <div className="mx-auto mt-8 max-w-sm rounded-3xl border border-dashed border-border bg-card/60 p-6 text-center"><div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Users className="size-5" /></div><p className="font-semibold">A fresh start</p><p className="mt-1 text-sm text-muted-foreground">Say hello and start the conversation.</p></div>}
        {!query && hasMore && messages.length > 0 && <div className="flex justify-center"><Button size="sm" variant="outline" className="rounded-full" onClick={() => void loadOlder()}>Load older messages</Button></div>}
        {query && result.isPending && <p className="text-sm text-muted-foreground">Searching…</p>}
        {query && result.isError && <p role="alert" className="text-sm text-destructive">Could not search this channel.</p>}
        {query && result.data?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No messages match this search.</p>}
        {shown.map((message, index) => {
          const previous = shown[index - 1];
          const newDay = !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
          return <div key={message.id} id={`channel-post-${message.id}`} className="scroll-m-8 space-y-1">
            {newDay && <div className="flex justify-center py-2"><span className="rounded-full border border-border bg-card px-3 py-1 text-[10px] font-semibold text-muted-foreground shadow-sm">{dateLabel(message.created_at)}</span></div>}
            <MessageItem reportScope="room" isAdmin={Boolean(channel.data?.admin)} message={message} currentUserId={user?.id || ""} onReply={setReply}
              onReact={(item, emoji) => { void toggleReaction(item.id, emoji).then(() => refresh()); }} onEdit={(item) => void mutate(item, false)} onDelete={(item) => void mutate(item, true)} onShare={(item) => void sharePost(item)} onBlockUser={(userId) => void blockMember(userId)} />
            {channel.data?.admin && <Button size="sm" variant="ghost" className="h-8 rounded-lg text-xs" onClick={async () => {
              const { error } = await supabase.rpc("set_chat_message_pin", { message: message.id, enabled: !message.pinned });
              if (error) setActionError("Could not update the pin."); else { refresh(); void pinned.refetch(); if (query) void result.refetch(); }
            }}>{message.pinned ? "Unpin" : "Pin message"}</Button>}
          </div>;
        })}
      </div>
      {showBottom && <Button type="button" size="icon" variant="secondary" aria-label="Scroll to latest messages" onClick={() => messageScroller.current?.scrollTo({ top: messageScroller.current.scrollHeight, behavior: "smooth" })} className="absolute bottom-20 right-4 z-20 size-10 rounded-full border border-border bg-card shadow-lg"><ArrowDown className="size-4" /></Button>}
      {(error || actionError) && <p role="alert" className="shrink-0 px-4 py-2 text-sm text-destructive">{error || actionError}</p>}
      {channel.data?.member_posting === false && !channel.data?.admin ? <p className="shrink-0 border-t bg-muted/40 p-3 text-center text-sm text-muted-foreground">Only administrators can post here.</p> : <MessageComposer scope="room" id={roomId} reply={reply?.content} clearReply={() => setReply(undefined)} onSend={(text, image, file, mime, size, voiceUrl, voiceDuration) => sendMessage(text, reply?.id ?? null, image, file, mime, size, voiceUrl, voiceDuration)} />}
      {channel.data && <ChannelShareDialog open={shareDialogOpen} onOpenChange={setShareDialogOpen} room={channel.data} onSuccess={() => { void refresh(); void channel.refetch(); }} />}
      {channel.data && <AdminChannelDialog open={editDialogOpen} onOpenChange={setEditDialogOpen} editingRoom={channel.data} onSuccess={() => { setEditDialogOpen(false); void channel.refetch(); }} />}
    </div>
  );
}
