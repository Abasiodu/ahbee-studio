"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase";
import {
  fetchChatMessages,
  sendChatMessage,
  addMessageReaction,
  removeMessageReaction,
  type ChatMessage,
} from "@/lib/chat";
import { useToast } from "@/components/ui/use-toast";

export function useChat(roomId: string | null) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const moreRef = useRef(true);

  const loadMessages = useCallback(async (before?: string) => {
    if (!roomId) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchChatMessages(roomId, 50, before);
      if (before) {
        setMessages((prev) => [...rows.reverse(), ...prev]);
      } else {
        setMessages(rows.reverse());
        moreRef.current = rows.length === 50;
      }
    } catch (err: any) {
      setError(err?.message || "Could not load messages.");
      toast({ title: "Error", description: err?.message || "Could not load messages.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [roomId, toast]);

  useEffect(() => {
    if (!roomId) return;
    const refresh = () => { void loadMessages(); };
    refresh();
    const channel = supabase.channel(`room:${roomId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `room_id=eq.${roomId}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages", filter: `room_id=eq.${roomId}` }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [roomId, loadMessages]);

  const sendMessage = useCallback(
    async (
      content: string,
      parentMessageId: string | null = null,
      imageUrl: string | null = null,
      fileUrl: string | null = null,
      fileType: string | null = null,
      fileSize: number | null = null,
      voiceUrl: string | null = null,
      voiceDuration: number | null = null
    ) => {
      if (!roomId) return;
      setSending(true);
      setError(null);
      try {
        const msg = await sendChatMessage(
          roomId,
          content,
          parentMessageId,
          imageUrl,
          fileUrl,
          fileType,
          fileSize,
          voiceUrl,
          voiceDuration
        );
        setMessages((prev) => prev.some((item) => item.id === msg.id) ? prev : [...prev, msg]);
        return msg;
      } catch (err: any) {
        setError(err?.message || "Could not send message.");
        toast({ title: "Error", description: err?.message || "Could not send message.", variant: "destructive" });
        return null;
      } finally {
        setSending(false);
      }
    },
    [roomId, toast]
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      const msg = messages.find((m) => m.id === messageId);
      const hasReaction = msg?.user_reaction === emoji;

      // Optimistic update
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          if (hasReaction) {
            return {
              ...m,
              reaction_count: Math.max(0, m.reaction_count - 1),
              user_reaction: m.user_reaction === emoji ? null : m.user_reaction,
            };
          }
          return {
            ...m,
            reaction_count: m.reaction_count + 1,
            user_reaction: emoji,
          };
        })
      );

      try {
        if (hasReaction) {
          await removeMessageReaction(messageId, emoji);
        } else {
          await addMessageReaction(messageId, emoji);
        }
      } catch (err: any) {
        // Revert optimistic update on error
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== messageId) return m;
            if (hasReaction) {
              return {
                ...m,
                reaction_count: m.reaction_count + 1,
                user_reaction: emoji,
              };
            }
            return {
              ...m,
              reaction_count: Math.max(0, m.reaction_count - 1),
              user_reaction: null,
            };
          })
        );
        toast({ title: "Error", description: err?.message || "Could not update reaction.", variant: "destructive" });
      }
    },
    [messages, toast]
  );

  const loadMore = useCallback(() => {
    if (!roomId || loading || !moreRef.current) return;
    const oldest = messages[0];
    if (oldest) {
      loadMessages(oldest.created_at);
    }
  }, [roomId, loading, messages, loadMessages]);

  return {
    messages,
    loading,
    sending,
    error,
    sendMessage,
    toggleReaction,
    loadMore,
    hasMore: moreRef.current,
    refresh: () => loadMessages(),
  };
}
