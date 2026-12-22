import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDirectMessages } from "@/hooks/useDirectMessages";
import { MessageItem } from "@/components/chat/MessageItem";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { VoiceCall } from "@/components/chat/VoiceCall";
import { Button } from "@/components/ui/button";
import { blockUser, isUserBlocked, unblockUser, type ChatMessage } from "@/lib/chat";
import { supabase } from "@/lib/supabase";

export function DirectMessageThread({ conversationId }: { conversationId: string }) {
  const { user } = useAuth();
  const { messages, loading, error, sendMessage, refresh } = useDirectMessages(conversationId);
  const [participant, setParticipant] = useState<string>();
  const [blocked, setBlocked] = useState(false);
  const [blockError, setBlockError] = useState("");
  const [reply, setReply] = useState<ChatMessage>();

  async function react(message: ChatMessage, emoji: string) {
    const table = supabase.from("direct_message_reactions");
    const { error } = await (message.user_reaction ? table.delete().eq("message_id", message.id).eq("user_id", user?.id) : table.insert({ message_id: message.id, emoji }));
    if (error) setBlockError("Could not react to this message."); else void refresh();
  }

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void (async () => {
      const { data } = await supabase.from("direct_message_participants").select("user_id").eq("conversation_id", conversationId).neq("user_id", user.id).limit(1).maybeSingle();
      if (!data) return;
      const saved = await isUserBlocked(data.user_id);
      if (active) { setParticipant(data.user_id); setBlocked(saved); }
    })();
    return () => { active = false; };
  }, [conversationId, user?.id]);

  return <div className="flex min-h-[32rem] flex-col">
    <div className="flex items-center justify-between gap-2 border-b px-4 py-2"><h2 className="font-semibold">Direct message</h2>{participant && <Button size="sm" variant="outline" onClick={async () => {
      setBlockError("");
      try { if (blocked) await unblockUser(participant); else await blockUser(participant); setBlocked(!blocked); }
      catch { setBlockError("Could not change the blocked status."); }
    }}>{blocked ? "Unblock user" : "Block user"}</Button>}</div>
    <div className="border-b p-3"><VoiceCall scope="dm" id={conversationId} /></div>
    <div className="max-h-[60vh] flex-1 space-y-3 overflow-y-auto p-4">
      {loading && !messages.length && <p>Loading conversation…</p>}
      {!loading && !messages.length && !error && <p className="text-muted-foreground">No messages yet.</p>}
      {messages.map((message) => <MessageItem reportScope="dm" key={message.id} currentUserId={user?.id ?? ""} message={{ ...message, room_id: conversationId, user_id: message.sender_id, username: message.sender_username, avatar_url: message.sender_avatar_url, parent_message_id: message.parent_message_id ?? null, reaction_count: message.reaction_count ?? 0, user_reaction: message.user_reaction ?? null, voice_url: message.voice_url ?? null, voice_duration: message.voice_duration ?? null }} onReply={blocked ? undefined : setReply} onReact={blocked ? undefined : react} />)}
    </div>
    {(error || blockError) && <p role="alert" className="px-4 py-2 text-sm text-destructive">{error || blockError}</p>}
    {blocked ? <p className="border-t p-4 text-sm text-muted-foreground">Unblock this user to send messages again.</p> : <MessageComposer scope="dm" id={conversationId} reply={reply?.content} clearReply={() => setReply(undefined)} onSend={(text, image, file, mime, size, voiceUrl, voiceDuration) => sendMessage(text, image, file, mime, size, reply?.id ?? null, voiceUrl, voiceDuration)} />}
  </div>;
}
