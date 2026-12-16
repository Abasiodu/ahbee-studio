"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";

export function usePresence(roomId: string | null, userId: string | null) {
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const channelRef = useRef<any>(null);

  useEffect(() => {
    if (!roomId || !userId) return;

    const channel = supabase.channel(`presence:${roomId}`);

    channel
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "chat_room_members",
        filter: `room_id=eq.${roomId}`,
      }, () => {
        // Presence is tracked via channel presence, not DB
      })
      .subscribe();

    // Track presence in the channel
    channel
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          channel.track({ user_id: userId, online_at: new Date().toISOString() });
        }
      });

    channelRef.current = channel;

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channel);
        channelRef.current = null;
      }
    };
  }, [roomId, userId]);

  return { onlineUsers };
}
