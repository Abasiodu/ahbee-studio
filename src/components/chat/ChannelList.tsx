"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { fetchChatRooms } from "@/lib/chat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lock, Hash, Users } from "lucide-react";
import type { ChatRoom } from "@/lib/chat";

type ChannelListProps = {
  onSelect: (roomId: string) => void;
};

export function ChannelList({ onSelect }: ChannelListProps) {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchChatRooms()
      .then((r) => {
        setRooms(r);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-4 flex flex-col items-center justify-center h-full">
        <div className="h-4 w-12 rounded-full bg-muted animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      <div className="space-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Public Channels
        </h2>
        {rooms.map((room) => (
          <Button
            key={room.id}
            onClick={() => onSelect(room.id)}
            variant="outline"
            className="w-full justify-between text-left"
          >
            <div className="flex items-center gap-2">
              <Hash className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{room.name}</span>
              {room.is_default && <Badge variant="secondary" size="sm">Default</Badge>}
            </div>
            <span className="text-xs text-muted-foreground">Open</span>
          </Button>
        ))}
      </div>

      <div className="space-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Create Channel
        </h2>
        <p className="text-xs text-muted-foreground mb-2">
          Channel creation requires administrator privileges.
        </p>
        <Button
          variant="outline"
          className="w-full text-left"
          disabled
          title="Admin only"
        >
            <Plus className="h-4 w-4 mr-2" />
            New Channel
        </Button>
      </div>
    </div>
  );
}
