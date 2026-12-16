"use client";

import { useState, useRef, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/lib/supabase";
import {
  Send,
  Paperclip,
  Image as ImageIcon,
  Smile,
  Reply,
} from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import type { ChatMessage } from "@/lib/chat";

type MessageComposerProps = {
  roomId: string;
};

export function MessageComposer({ roomId }: MessageComposerProps) {
  const { user, profile } = useAuth();
  const { sendMessage, sending, toggleReaction } = useChat(roomId);
  const { toast } = useToast();
  const [content, setContent] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && files.length === 0) return;

    let imageUrl: string | null = null;
    let fileUrl: string | null = null;
    let fileType: string | null = null;
    let fileSize: number | null = null;

    if (files.length > 0) {
      const file = files[0];
      if (file.type.startsWith("image/")) {
        try {
          imageUrl = await uploadFile(file);
        } catch (err: any) {
          toast({ title: "Upload failed", description: err?.message || "Could not upload image.", variant: "destructive" });
          return;
        }
      } else {
        try {
          fileUrl = await uploadFile(file);
          fileType = file.type;
          fileSize = file.size;
        } catch (err: any) {
          toast({ title: "Upload failed", description: err?.message || "Could not upload file.", variant: "destructive" });
          return;
        }
      }
    }

    await sendMessage(
      content,
      replyTo?.id || null,
      imageUrl,
      fileUrl,
      fileType,
      fileSize
    );
    setContent("");
    setFiles([]);
    setReplyTo(null);
  };

  const uploadFile = async (file: File): Promise<string> => {
    const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const path = `room/${roomId}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-attachments")
      .upload(path, file, { upsert: false, cacheControl: "3600" });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from("chat-attachments").getPublicUrl(path);
    return data.publicUrl;
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length > 0) {
      setFiles(selected);
    }
  };

  const removeFile = (index: number) => {
    setFiles(files.filter((_, i) => i !== index));
  };

  const handleReply = (msg: ChatMessage) => {
    setReplyTo(msg);
    textareaRef.current?.focus();
  };

  const clearReply = () => setReplyTo(null);

  return (
    <div className="border-t border-border bg-background p-4">
      {replyTo && (
        <div className="flex items-center gap-2 p-2 bg-muted/50 rounded-lg border border-border/50 mb-3">
          <Reply className="h-4 w-4 text-muted-foreground" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-foreground truncate">
              {replyTo.username || "User"}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {replyTo.content}
            </p>
          </div>
          <button
            onClick={clearReply}
            className="text-muted-foreground hover:text-destructive"
          >
            ✕
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Type a message…"
            rows={1}
            maxRows={4}
            className="resize-none"
            disabled={sending}
          />
          {files.length > 0 && (
            <div className="absolute top-2 right-2 flex gap-1">
              {files.map((file, i) => (
                <div key={i} className="flex items-center gap-1 px-2 py-1 bg-orange-500/10 rounded-lg text-xs text-orange-600">
                  <span>{file.name}</span>
                  <button
                    onClick={() => removeFile(i)}
                    className="ml-1 hover:text-orange-800"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-end gap-1">
          <button
            type="button"
            onClick={() => {
              document.getElementById("file-input")?.click();
            }}
            className="p-2 text-muted-foreground hover:text-foreground rounded-md transition-colors"
            title="Attach file"
          >
            <Paperclip className="h-4 w-4" />
            <input
              id="file-input"
              type="file"
              className="hidden"
              onChange={handleFileSelect}
              multiple={false}
            />
          </button>
          <Button
            type="submit"
            disabled={sending || (!content.trim() && files.length === 0)}
            className="px-4"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </form>

      {sending && (
        <p className="text-xs text-muted-foreground text-center mt-2">
          Sending…
        </p>
      )}
    </div>
  );
}
