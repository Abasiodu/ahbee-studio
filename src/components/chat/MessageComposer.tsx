"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Smile } from "lucide-react";
import { uploadChatFile } from "@/lib/chat";
import { VoiceRecorder } from "@/components/chat/VoiceRecorder";

export function MessageComposer({ scope, id, reply, clearReply, onSend }: {
  scope: "room" | "dm";
  id: string;
  reply?: string;
  clearReply?: () => void;
  onSend: (text: string, image: string | null, attachment: string | null, mime: string | null, bytes: number | null, voiceUrl: string | null, voiceDuration: number | null) => Promise<unknown>;
}) {
  const inputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [voiceDuration, setVoiceDuration] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "44px";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }, [text]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (!text.trim() && !file && !voiceUrl)) return;
    setBusy(true);
    setError("");
    try {
      const path = file ? await uploadChatFile(file, scope, id) : null;
      const image = file?.type.startsWith("image/");
      if (await onSend(text.trim(), image ? path : null, image ? null : path, file?.type ?? null, file?.size ?? null, voiceUrl, voiceDuration)) {
        setText(""); setFile(undefined); setVoiceUrl(null); setVoiceDuration(null); clearReply?.();
      }
    } catch (error) { setError(error instanceof Error ? error.message : "Could not attach this file."); }
    finally { setBusy(false); }
  }

  const insertEmoji = (emoji: string) => {
    const input = textareaRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    setText(next);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const handleVoiceNote = (voiceUrl: string, duration: number) => {
    setVoiceUrl(voiceUrl);
    setVoiceDuration(duration);
  };

  return <form className="z-10 shrink-0 border-t border-border bg-background/95 px-3 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-4" onSubmit={submit}>
    {(reply !== undefined || file || voiceUrl || error) && <div className="mx-auto mb-2 flex w-full min-w-0 max-w-4xl flex-col gap-1.5">
      {reply !== undefined && <div className="flex min-w-0 items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm"><span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">Replying to: {reply}</span><Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" onClick={clearReply} aria-label="Cancel reply"><X className="size-4" /></Button></div>}
      {file && <div className="flex min-w-0 items-center gap-2 text-sm"><Paperclip className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{file.name}</span><Button type="button" size="sm" variant="ghost" className="min-h-9 shrink-0" onClick={() => setFile(undefined)}>Remove</Button></div>}
      {voiceUrl && <div className="flex min-w-0 items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">Voice note ({Math.floor((voiceDuration ?? 0) / 60)}:{String((voiceDuration ?? 0) % 60).padStart(2, "0")})</span><Button type="button" size="sm" variant="ghost" className="min-h-9 shrink-0" onClick={() => { setVoiceUrl(null); setVoiceDuration(null); }}>Remove</Button></div>}
      {error && <p role="alert" className="break-words text-sm text-destructive [overflow-wrap:anywhere]">{error}</p>}
    </div>}
    <div className="mx-auto flex w-full min-w-0 max-w-4xl items-end gap-2 rounded-2xl">
      <label htmlFor={inputId} className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground transition-colors hover:bg-muted focus-within:ring-2 focus-within:ring-ring" title="Attach a file">
        <Paperclip className="size-5" /><span className="sr-only">Attach a file</span>
        <input id={inputId} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={(event) => { setFile(event.target.files?.[0]); event.target.value = ""; }} />
      </label>
      <Textarea ref={textareaRef} className="min-h-11 max-h-[120px] min-w-0 flex-1 resize-none overflow-y-auto rounded-3xl border-border px-4 py-2.5 text-base leading-5 shadow-sm" rows={1} aria-label="Message" placeholder="Message" maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />
      <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label="Insert emoji"><Smile className="size-5" /></Button></PopoverTrigger><PopoverContent align="end" className="w-auto rounded-2xl p-1.5"><div className="grid grid-cols-6 gap-1">{["😀", "😂", "🥰", "😍", "👍", "👏", "🎉", "🔥", "🙏", "❤️", "🤔", "✨"].map((emoji) => <button type="button" key={emoji} onClick={() => insertEmoji(emoji)} className="grid size-9 place-items-center rounded-xl text-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Insert ${emoji}`}>{emoji}</button>)}</div></PopoverContent></Popover>
      <VoiceRecorder scope={scope} id={id} onVoiceNote={handleVoiceNote} />
      <Button type="submit" aria-label="Send message" title="Send message" size="icon" className="size-11 shrink-0 rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90" disabled={busy || (!text.trim() && !file && !voiceUrl)}>
        {busy ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <Send className="size-4" />}
      </Button>
    </div>
  </form>;
}
