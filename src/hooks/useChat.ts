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
  const requestRef = useRef(0);

  const loadMessages = useCallback(async (before?: string, background = false) => {
    if (!roomId) return;
    const requestId = ++requestRef.current;
    if (!background) setLoading(true);
    setError(null);
    try {
      const rows = (await fetchChatMessages(roomId, 50, before)).reverse();
      if (requestId !== requestRef.current) return;
      if (before) {
        moreRef.current = rows.length === 50;
        setMessages((prev) => [...rows.filter((row) => !prev.some((item) => item.id === row.id)), ...prev]);
      } else if (background) {
        setMessages((prev) => {
          const merged = new Map(prev.map((item) => [item.id, item]));
          for (const row of rows) merged.set(row.id, { ...merged.get(row.id), ...row });
          return [...merged.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
        });
      } else {
        setMessages(rows);
        moreRef.current = rows.length === 50;
      }
    } catch (err: any) {
      if (requestId !== requestRef.current) return;
      setError(err?.message || "Could not load messages.");
      toast({ title: "Error", description: err?.message || "Could not load messages.", variant: "destructive" });
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [roomId, toast]);

  useEffect(() => {
    if (!roomId) return;
    const refresh = () => { void loadMessages(undefined, true); };
    void loadMessages();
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

  const loadMore = useCallback(async () => {
    if (!roomId || loading || !moreRef.current) return;
    const oldest = messages[0];
    if (oldest) await loadMessages(oldest.created_at);
  }, [roomId, loading, messages, loadMessages]);

  const loadMessage = useCallback(async (messageId: string) => {
    if (!roomId || messages.some((message) => message.id === messageId)) return;
    const { data, error } = await supabase.from("chat_messages").select("created_at").eq("id", messageId).eq("room_id", roomId).maybeSingle();
    if (error) throw error;
    if (!data) return;
    let cursor = messages[0]?.created_at;
    while (cursor && cursor > data.created_at) {
      const rows = (await fetchChatMessages(roomId, 50, cursor)).reverse();
      if (!rows.length) break;
      setMessages((prev) => [...rows.filter((row) => !prev.some((item) => item.id === row.id)), ...prev]);
      if (rows.some((row) => row.id === messageId) || rows.length < 50) break;
      cursor = rows[0].created_at;
    }
  }, [roomId, messages]);

  return {
    messages,
    loading,
    sending,
    error,
    sendMessage,
    toggleReaction,
    loadMore,
    loadMessage,
    hasMore: moreRef.current,
    refresh: () => loadMessages(undefined, true),
  };
}
