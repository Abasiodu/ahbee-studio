import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDirectMessages } from "@/hooks/useDirectMessages";
import { MessageItem } from "@/components/chat/MessageItem";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { Button } from "@/components/ui/button";
import { blockUser, getVoiceNoteStoragePath, isChatAdmin, isUserBlocked, unblockUser, type ChatMessage } from "@/lib/chat";
import { supabase } from "@/lib/supabase";

type DirectMessageThreadProps = {
  conversationId: string;
};

export function DirectMessageThread({ conversationId }: DirectMessageThreadProps) {
  const { user } = useAuth();
  const { messages, loading, error, sendMessage, refresh } = useDirectMessages(conversationId);
  const [participant, setParticipant] = useState<string>();
  const [participantName, setParticipantName] = useState("Chat participant");
  const [blocked, setBlocked] = useState(false);
  const [blockError, setBlockError] = useState("");
  const [reply, setReply] = useState<ChatMessage>();
  const [isAdmin, setIsAdmin] = useState(false);
  const [actionError, setActionError] = useState("");

  async function react(message: ChatMessage, emoji: string) {
    const table = supabase.from("direct_message_reactions");
    if (message.user_reaction === emoji) {
      const { error } = await table.delete().eq("message_id", message.id).eq("user_id", user?.id).eq("emoji", emoji);
      if (error) setBlockError("Could not react to this message."); else void refresh();
      return;
    }
    if (message.user_reaction) {
      const { error } = await table.delete().eq("message_id", message.id).eq("user_id", user?.id).eq("emoji", message.user_reaction);
      if (error) { setBlockError("Could not react to this message."); return; }
    }
    const { error } = await table.insert({ message_id: message.id, emoji });
    if (error) setBlockError("Could not react to this message."); else void refresh();
  }

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void (async () => {
      const { data } = await supabase.from("direct_message_participants")
        .select("user_id, profiles:community_person(username, full_name)")
        .eq("conversation_id", conversationId).neq("user_id", user.id).limit(1).maybeSingle();
      if (!data) return;
      const saved = await isUserBlocked(data.user_id);
      const profile = data.profiles as { username?: string | null; full_name?: string | null } | null;
      if (active) {
        setParticipant(data.user_id);
        setParticipantName(profile?.full_name || profile?.username || "Chat participant");
        setBlocked(saved);
      }
    })();
    return () => { active = false; };
  }, [conversationId, user?.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!user?.id) return;
      const admin = await isChatAdmin();
      if (active) setIsAdmin(admin);
    })();
    return () => { active = false; };
  }, [user?.id]);

  async function deleteMessage(message: ChatMessage) {
    setActionError("");
    if (!window.confirm("Delete this message?")) return;
    const { error } = await supabase
      .from("direct_messages")
      .update({ content: "", image_url: null, file_url: null, file_type: null, file_size: null, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", message.id)
      .eq("conversation_id", conversationId);
    if (error) {
      setActionError("Could not delete this message.");
      return;
    }
    if (message.file_type === "audio/webm" && message.file_url) {
      const path = getVoiceNoteStoragePath(message.file_url);
      if (path) {
        const { error: storageError } = await supabase.storage.from("voice-notes").remove([path]);
        if (storageError) setActionError("Message deleted, but its voice note file could not be removed.");
      }
    }
    void refresh();
  }


  return <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
    <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-border bg-background/95 px-3 py-2.5 backdrop-blur sm:px-4">
      <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Direct message</p><h2 className="truncate text-sm font-semibold sm:text-base">{participantName}</h2></div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {participant && <Button size="sm" variant="outline" onClick={async () => {
          setBlockError("");
          try { if (blocked) await unblockUser(participant); else await blockUser(participant); setBlocked(!blocked); }
          catch { setBlockError("Could not change the blocked status."); }
        }}>{blocked ? "Unblock user" : "Block user"}</Button>}
      </div>
    </header>
    <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4">
      {loading && !messages.length && <p>Loading conversation…</p>}
      {!loading && !messages.length && !error && <p className="text-muted-foreground">No messages yet.</p>}
      {messages.map((message) => <MessageItem reportScope="dm" isAdmin={isAdmin} key={message.id} currentUserId={user?.id ?? ""} message={{ ...message, room_id: conversationId, user_id: message.sender_id, username: message.sender_username, avatar_url: message.sender_avatar_url, parent_message_id: message.parent_message_id ?? null, reaction_count: message.reaction_count ?? 0, user_reaction: message.user_reaction ?? null, voice_url: message.voice_url ?? null, voice_duration: message.voice_duration ?? null }} onReply={blocked ? undefined : setReply} onReact={blocked ? undefined : react} onDelete={isAdmin ? deleteMessage : undefined} />)}
    </div>
    {(error || blockError || actionError) && <p role="alert" className="px-4 py-2 text-sm text-destructive">{error || blockError || actionError}</p>}
    {blocked ? <p className="border-t p-4 text-sm text-muted-foreground">Unblock this user to send messages again.</p> : <MessageComposer scope="dm" id={conversationId} reply={reply?.content} clearReply={() => setReply(undefined)} onSend={(text, image, file, mime, size, voiceUrl, voiceDuration) => sendMessage(text, image, file, mime, size, reply?.id ?? null, voiceUrl, voiceDuration)} />}
  </div>;
}
