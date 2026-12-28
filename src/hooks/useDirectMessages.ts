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
  const moreRef = useRef(true);
  const requestRef = useRef(0);

  const loadMessages = useCallback(async (before?: string, background = false) => {
    if (!conversationId) return;
    const requestId = ++requestRef.current;
    if (!background) setLoading(true);
    setError(null);
    try {
      const rows = (await fetchDirectMessages(conversationId, 50, before)).reverse();
      if (requestId !== requestRef.current) return;
      if (before) {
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
  }, [conversationId, toast]);

  useEffect(() => {
    if (!conversationId) return;
    const refresh = () => { void loadMessages(undefined, true); void supabase.rpc("mark_dm_read", { conversation: conversationId }); };
    void loadMessages();
    void supabase.rpc("mark_dm_read", { conversation: conversationId });
    const channel = supabase.channel(`dm:${conversationId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conversationId}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conversationId}` }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [conversationId, loadMessages]);

  const sendMessage = useCallback(
    async (
      content: string,
      imageUrl: string | null = null,
      fileUrl: string | null = null,
      fileType: string | null = null,
      fileSize: number | null = null,
      replyId: string | null = null,
      voiceUrl: string | null = null,
      voiceDuration: number | null = null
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
          fileSize,
          replyId,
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
    [conversationId, toast]
  );

  return {
    messages,
    loading,
    sending,
    error,
    sendMessage,
    refresh: () => loadMessages(undefined, true),
  };
}

export function useUserSearch() {
  const { toast } = useToast();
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
