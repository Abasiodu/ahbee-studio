"use client";

import { useState } from "react";
import { formatRelativeDate } from "@/lib/utils";
import { AvatarWithUsername } from "@/components/chat/AvatarWithUsername";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  MessageCircle2,
  ThumbsUp,
  Heart,
  Fire,
  Rocket,
  Clock,
  Image,
  Paperclip,
  MoreHorizontal,
  Reply,
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useChat } from "@/hooks/useChat";
import type { ChatMessage } from "@/lib/chat";

type MessageItemProps = {
  message: ChatMessage;
  currentUserId: string;
  isOwn?: boolean;
  onReply?: (message: ChatMessage) => void;
  onReport?: (message: ChatMessage) => void;
};

export function MessageItem({
  message,
  currentUserId,
  isOwn = message.user_id === currentUserId,
  onReply,
  onReport,
}: MessageItemProps) {
  const [showMenu, setShowMenu] = useState(false);
  const { toggleReaction } = useChat(message.room_id);

  const reactions = [
    { emoji: "👍", label: "Thumbs up", icon: ThumbsUp },
    { emoji: "❤️", label: "Heart", icon: Heart },
    { emoji: "🔥", label: "Fire", icon: Fire },
    { emoji: "🚀", label: "Rocket", icon: Rocket },
  ];

  const isReply = !!message.parent_message_id;
  const time = message.created_at
    ? new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";

  const handleReaction = (emoji: string) => {
    toggleReaction(message.id, emoji);
  };

  const handleDelete = () => {
    if (window.confirm("Delete this message?")) {
      // Deletion is handled via RLS - the message row is deleted from the DB
      // and realtime propagates the removal. We need a delete function.
      // For now, we'll just mark it visually.
      setShowMenu(false);
    }
  };

  return (
    <div
      className={`flex gap-3 ${
        isOwn ? "flex-row-reverse" : ""
      } mb-4`}
    >
      {!isOwn && (
        <div className="shrink-0">
          <AvatarWithUsername
            username={message.username}
            avatarUrl={message.avatar_url}
            size="sm"
          />
        </div>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          {!isOwn && (
            <span className="text-xs font-semibold text-foreground">
              {message.username || "User"}
            </span>
          )}
          {isReply && (
            <span className="text-xs text-muted-foreground">Replying</span>
          )}
          <span className="text-xs text-muted-foreground">{time}</span>
          {isOwn && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-1 opacity-0 hover:opacity-100 group-hover:opacity-100"
                  onClick={() => setShowMenu(!showMenu)}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={handleDelete} className="text-destructive">
                  Delete
                </DropdownMenuItem>
                {onReport && (
                  <DropdownMenuItem onClick={() => { setShowMenu(false); onReport(message); }}>
                    Report
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        <div
          className={`${
            isOwn
              ? "bg-orange-500 text-white rounded-2xl rounded-tl-none"
              : "bg-muted rounded-2xl rounded-tr-none"
          } p-3 max-w-[80%] break-words`}
        >
          {message.content}

          {message.image_url && (
            <div className="mt-2">
              <img
                src={message.image_url}
                alt="Attachment"
                className="max-w-xs max-h-48 rounded-lg object-cover cursor-pointer"
              />
            </div>
          )}
          {message.file_url && !message.image_url && (
            <div className="mt-2 flex items-center gap-2 text-sm text-orange-600">
              <Paperclip className="h-4 w-4" />
              <span>Attachment</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 mt-2">
          {reactions.map((r) => (
            <Button
              key={r.emoji}
              variant="ghost"
              size="sm"
              className="h-8 w-8 rounded-full p-0"
              onClick={() => handleReaction(r.emoji)}
              aria-label={r.label}
            >
              <r.icon className="h-4 w-4" />
              <span className="text-[10px]">
                {message.reaction_count > 0 ? message.reaction_count : ""}
              </span>
            </Button>
          ))}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => onReply?.(message)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            <MessageCircle2 className="h-3 w-3 mr-1" />
            Reply
          </Button>

          {isOwn && (
            <span className="text-[10px] text-muted-foreground">
              {message.user_reaction ? "You reacted" : ""}
            </span>
          )}
        </div>
      </div>

      {isOwn && (
        <div className="shrink-0">
          <AvatarWithUsername
            username={message.username}
            avatarUrl={message.avatar_url}
            size="sm"
          />
        </div>
      )}
    </div>
  );
}
