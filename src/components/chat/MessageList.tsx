"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { MessageItem } from "@/components/chat/MessageItem";
import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

type MessageListProps = {
  roomId: string;
};

export function MessageList({ roomId }: MessageListProps) {
  const { user } = useAuth();
  const { messages, loading, sending, loadMore, hasMore, refresh } = useChat(roomId);
  const containerRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  const scrollToBottom = useCallback(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    if (atBottom || sending) {
      scrollToBottom();
    }
  }, [messages, atBottom, sending]);

  const handleScroll = () => {
    if (containerRef.current) {
      const nearBottom = containerRef.current.scrollTop + containerRef.current.clientHeight >= containerRef.current.scrollHeight - 50;
      setAtBottom(nearBottom);
      if (!nearBottom && hasMore && containerRef.current.scrollTop < 100) {
        loadMore();
      }
    }
  };

  if (loading && messages.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin mb-2" />
        <p className="text-muted-foreground">Loading messages…</p>
      </div>
    );
  }

  return (
    <Card className="flex-1 min-h-0 border-t-0 border-b-0 overflow-hidden">
      <CardContent className="p-0">
        <ScrollArea className="h-full" onScroll={handleScroll}>
          <div className="p-4 space-y-4" ref={containerRef}>
            {messages.map((msg) => (
              <MessageItem
                key={msg.id}
                message={msg}
                currentUserId={user?.id || ""}
              />
            ))}
            {hasMore && (
              <div className="text-center py-2">
                <Button variant="ghost" size="sm" onClick={loadMore}>
                  Load more
                </Button>
              </div>
            )}
          </div>
          <ScrollBar />
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
