"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import {
  fetchNotifications,
  markNotificationRead,
  type Notification,
} from "@/lib/chat";
import { useToast } from "@/components/ui/use-toast";

export function useNotifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchNotifications(50);
      setNotifications(rows);
      setUnreadCount(rows.filter((n) => !n.read).length);
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not load notifications.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();

    const channel = supabase.channel("notifications");

    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
        },
        (payload: any) => {
          const notif = payload.new as Notification;
          setNotifications((prev) => [notif, ...prev]);
          setUnreadCount((c) => c + 1);
          toast({ title: "New Notification", description: notif.type });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, toast]);

  const markRead = useCallback(async (id: string) => {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not mark as read.", variant: "destructive" });
    }
  }, [toast]);

  const markAllRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }, [notifications]);

  return {
    notifications,
    loading,
    unreadCount,
    markRead,
    markAllRead,
    refresh: load,
  };
}
