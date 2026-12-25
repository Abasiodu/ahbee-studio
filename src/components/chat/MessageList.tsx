import { useEffect, useState } from "react";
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
import { VoiceCall } from "@/components/chat/VoiceCall";
import { Phone, Share2 } from "lucide-react";

export function MessageList({ roomId }: { roomId: string }) {
  const { user } = useAuth();
  const { messages, loading, error, sendMessage, toggleReaction, loadMore, hasMore, refresh } = useChat(roomId);
  const [reply, setReply] = useState<ChatMessage>();
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [ongoingCall, setOngoingCall] = useState<{ id: string; started_at: string } | null>(null);
  const [joinAttempt, setJoinAttempt] = useState(0);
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

  useEffect(() => {
    let active = true;
    const refreshCall = async () => {
      const { data } = await supabase.from("call_history").select("id,started_at")
        .eq("channel_id", roomId).eq("status", "ongoing").order("started_at", { ascending: false }).limit(1).maybeSingle();
      if (active) setOngoingCall(data || null);
    };
    void refreshCall();
    const callChannel = supabase.channel(`ongoing-channel-call:${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "call_history", filter: `channel_id=eq.${roomId}` }, () => { void refreshCall(); })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(callChannel); };
  }, [roomId]);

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
    if (result.error) {
      setActionError("Could not update this message.");
      return;
    }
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
    <div className="flex min-h-[32rem] flex-col">
      <header className="space-y-2 border-b p-3">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="font-semibold">{channel.data?.name || "Channel"}</h2>
          <div className="flex items-center gap-1">
            {channel.data?.admin && <Button variant="outline" size="sm" onClick={announce}>Post announcement</Button>}
            {channel.data?.admin && (
              <Button variant="outline" size="sm" onClick={() => setShareDialogOpen(true)}>
                <Share2 className="h-3.5 w-3.5 mr-1" /> Share
              </Button>
            )}
          </div>
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); }}>
          <Input className="min-w-0 flex-1" aria-label="Search channel messages" placeholder="Search channel messages" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
          <Button size="sm" variant="outline">Search</Button>
          {query && <Button size="sm" type="button" variant="ghost" onClick={() => { setQuery(""); setSearch(""); }}>Clear</Button>}
        </form>
        {!!pinned.data?.length && (
          <details className="rounded-md bg-muted px-3 py-2 text-sm">
            <summary>Pinned messages ({pinned.data.length})</summary>
            <ul className="mt-2 space-y-2">
              {pinned.data.map((item) => (
                <li className="break-words" key={item.id}>
                  {item.announcement ? "Announcement: " : ""}{item.content || "Attachment"}
                </li>
              ))}
            </ul>
          </details>
        )}
      </header>
      {ongoingCall && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-500/20 bg-orange-500/10 px-3 py-3 sm:px-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-orange-800">Voice call ongoing · #{channel.data?.name || "Channel"}</p>
            <p className="text-xs text-muted-foreground">Started {new Date(ongoingCall.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
          <Button size="sm" onClick={() => setJoinAttempt((attempt) => attempt + 1)}>
            <Phone className="mr-2 size-4" /> Join call
          </Button>
        </div>
      )}
      {ongoingCall && joinAttempt > 0 && (
        <div className="border-t p-3">
          <VoiceCall key={`${roomId}:${ongoingCall.id}:${joinAttempt}`} scope="room" id={roomId} callId={ongoingCall.id} launchMode="incoming" />
        </div>
      )}
      <div className="max-h-[60vh] flex-1 space-y-3 overflow-y-auto p-4">
        {loading && !messages.length && <p>Loading messages…</p>}
        {!query && !loading && !messages.length && !error && <p className="text-muted-foreground">No messages yet. Start the conversation.</p>}
        {!query && hasMore && messages.length > 0 && <Button size="sm" variant="outline" onClick={loadMore}>Load older messages</Button>}
        {query && result.isPending && <p>Searching…</p>}
        {query && result.isError && <p>Could not search this channel.</p>}
        {query && result.data?.length === 0 && <p>No messages match this search.</p>}
        {shown.map((message) => (
          <div className="space-y-1" key={message.id}>
            <MessageItem
              reportScope="room"
              isAdmin={Boolean(channel.data?.admin)}
              message={message}
              currentUserId={user?.id || ""}
              onReply={setReply}
              onReact={(item, emoji) => { void toggleReaction(item.id, emoji).then(() => refresh()); }}
              onEdit={(item) => void mutate(item, false)}
              onDelete={(item) => void mutate(item, true)}
              onBlockUser={(userId) => void blockMember(userId)}
            />
            {channel.data?.admin && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const { error } = await supabase.rpc("set_chat_message_pin", { message: message.id, enabled: !message.pinned });
                  if (error) setActionError("Could not update the pin.");
                  else {
                    refresh();
                    void pinned.refetch();
                    if (query) void result.refetch();
                  }
                }}
              >
                {message.pinned ? "Unpin" : "Pin message"}
              </Button>
            )}
          </div>
        ))}
      </div>
      {(error || actionError) && <p role="alert" className="px-4 py-2 text-sm text-destructive">{error || actionError}</p>}
      {channel.data?.member_posting === false && !channel.data?.admin ? (
        <p className="border-t p-3 text-sm text-muted-foreground">Only administrators can post here.</p>
      ) : (
        <MessageComposer
          scope="room"
          id={roomId}
          reply={reply?.content}
          clearReply={() => setReply(undefined)}
          onSend={(text, image, file, mime, size, voiceUrl, voiceDuration) =>
            sendMessage(text, reply?.id ?? null, image, file, mime, size, voiceUrl, voiceDuration)
          }
        />
      )}
      {channel.data && (
        <ChannelShareDialog
          open={shareDialogOpen}
          onOpenChange={setShareDialogOpen}
          room={channel.data}
          onSuccess={() => void refresh()}
        />
      )}
    </div>
  );
}
