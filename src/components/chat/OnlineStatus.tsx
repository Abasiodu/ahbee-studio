"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type OnlineStatusProps = {
  userId: string;
  className?: string;
};

export function OnlineStatus({ userId, className }: OnlineStatusProps) {
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    const channel = supabase.channel(`user-status:${userId}`);

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setIsOnline(Object.keys(state).length > 0);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          channel.track({ online_at: new Date().toISOString() });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return (
    <span
      className={`flex items-center gap-1 ${className || ""}`}
      title={isOnline ? "Online" : "Offline"}
    >
      <span
        className={`w-2 h-2 rounded-full ${
          isOnline ? "bg-green-500" : "bg-muted"
        }`}
      />
      <span className="text-xs font-medium">{isOnline ? "Online" : "Offline"}</span>
    </span>
  );
}
