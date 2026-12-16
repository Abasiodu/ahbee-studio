"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDirectMessages } from "@/hooks/useDirectMessages";
import { MessageItem } from "@/components/chat/MessageItem";
import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

type DirectMessageThreadProps = {
  conversationId: string;
};

export function DirectMessageThread({ conversationId }: DirectMessageThreadProps) {
  const { user } = useAuth();
  const { messages, loading, sending, sendMessage } = useDirectMessages(conversationId);
  const containerRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  };

  // We need to use the composer from MessageComposer but adapted for DM
  // For now, inline a simple composer
  const [content, setContent] = useState("");

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    await sendMessage(content);
    setContent("");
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
        <ScrollArea className="h-full">
          <div className="p-4 space-y-4" ref={containerRef}>
            {messages.map((msg) => (
              <MessageItem
                key={msg.id}
                message={{
                  ...msg,
                  room_id: conversationId,
                  user_id: msg.sender_id,
                  username: msg.sender_username,
                  avatar_url: msg.sender_avatar_url,
                } as any}
                currentUserId={user?.id || ""}
              />
            ))}
          </div>
          <ScrollBar />
        </ScrollArea>
        <form onSubmit={handleSend} className="border-t border-border bg-background p-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Type a message…"
                className="w-full px-4 py-2 bg-input border border-input rounded-full focus:ring-2 focus:ring-orange-500 outline-none disabled:opacity-50"
                disabled={sending}
              />
            </div>
            <button
              type="submit"
              disabled={sending || !content.trim()}
              className="px-4 py-2 bg-orange-500 text-white rounded-full disabled:opacity-50 hover:bg-orange-600 transition-colors"
            >
              Send
            </button>
          </div>
          {sending && (
            <p className="text-xs text-muted-foreground text-center mt-2">Sending…</p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
