"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase";
import {
  fetchDirectMessages,
  sendDirectMessage,
  createDirectMessageConversation,
  searchUsersByUsername,
  fetchUserProfile,
  type DirectMessage,
  type DirectMessageConversation,
} from "@/lib/chat";
import { useToast } from "@/components/ui/use-toast";

export function useDirectMessages(conversationId: string | null) {
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const channelRef = useRef<any>(null);
  const moreRef = useRef(true);

  const loadMessages = useCallback(async (before?: string) => {
    if (!conversationId) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchDirectMessages(conversationId, 50, before);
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
  }, [conversationId, toast]);

  useEffect(() => {
    if (!conversationId) return;
    loadMessages();
    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [conversationId, loadMessages]);

  useEffect(() => {
    if (!conversationId) return;

    const channel = supabase.channel(`dm:${conversationId}`);

    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "direct_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload: any) => {
          const newMsg = payload.new as any;
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === newMsg.id);
            if (exists) return prev;
            return [
              ...prev,
              {
                ...newMsg,
                sender_username: newMsg.profiles?.username || null,
                sender_avatar_url: newMsg.profiles?.avatar_url || null,
              } as DirectMessage,
            ];
          });
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [conversationId]);

  const sendMessage = useCallback(
    async (
      content: string,
      imageUrl: string | null = null,
      fileUrl: string | null = null,
      fileType: string | null = null,
      fileSize: number | null = null
    ) => {
      if (!conversationId) return;
      setSending(true);
      setError(null);
      try {
        const msg = await sendDirectMessage(
          conversationId,
          content,
          imageUrl,
          fileUrl,
          fileType,
          fileSize
        );
        setMessages((prev) => [...prev, msg]);
        return msg;
      } catch (err: any) {
        setError(err?.message || "Could not send message.");
        toast({ title: "Error", description: err?.message || "Could not send message.", variant: "destructive" });
        return null;
      } finally {
        setSending(false);
      }
    },
    [conversationId, toast]
  );

  return {
    messages,
    loading,
    sending,
    error,
    sendMessage,
    refresh: () => loadMessages(),
  };
}

export function useUserSearch() {
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const search = useCallback(async (query: string) => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const users = await searchUsersByUsername(query);
      setResults(users);
    } catch (err: any) {
      setResults([]);
      toast({ title: "Error", description: err?.message || "Search failed.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  return { results, loading, search };
}

export function useCreateDM() {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const create = useCallback(async (participantId: string): Promise<string | null> => {
    setCreating(true);
    setError(null);
    try {
      const convId = await createDirectMessageConversation(participantId);
      return convId;
    } catch (err: any) {
      setError(err?.message || "Could not start conversation.");
      toast({ title: "Error", description: err?.message || "Could not start conversation.", variant: "destructive" });
      return null;
    } finally {
      setCreating(false);
    }
  }, [toast]);

  return { create, creating, error };
}

export function useUserProfile(userId: string) {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchUserProfile(userId)
      .then((p) => {
        setProfile(p);
        setLoading(false);
      })
      .catch(() => {
        setProfile(null);
        setLoading(false);
      });
  }, [userId]);

  return { profile, loading };
}
