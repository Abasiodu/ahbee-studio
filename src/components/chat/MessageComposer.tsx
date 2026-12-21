"use client";

import { useId, useState } from "react";
import { Mic, Paperclip, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [voiceDuration, setVoiceDuration] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  const handleVoiceNote = (voiceUrl: string, duration: number) => {
    setVoiceUrl(voiceUrl);
    setVoiceDuration(duration);
  };

  return <form className="space-y-2 border-t p-3" onSubmit={submit}>
    {reply !== undefined && <div className="flex gap-2 rounded-md bg-muted px-2 py-1 text-sm"><span className="min-w-0 flex-1 truncate">Replying to: {reply}</span><button type="button" onClick={clearReply}>Cancel</button></div>}
    {file && <div className="flex gap-2 text-sm"><span className="min-w-0 truncate">{file.name}</span><button type="button" onClick={() => setFile(undefined)}>Remove</button></div>}
    {voiceUrl && <div className="flex gap-2 text-sm"><span className="min-w-0 truncate">Voice note ({Math.floor(voiceDuration / 60)}:{String(voiceDuration % 60).padStart(2, "0")})</span><button type="button" onClick={() => { setVoiceUrl(null); setVoiceDuration(null); }}>Remove</button></div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex items-end gap-2">
      <Textarea className="min-h-10 min-w-0 resize-y" rows={1} aria-label="Message" placeholder="Type a message…" maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />
      <label htmlFor={inputId} className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md border hover:bg-muted focus-within:ring-2" title="Attach a file"><Paperclip className="size-4" /><span className="sr-only">Attach a file</span><input id={inputId} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={(event) => { setFile(event.target.files?.[0]); event.target.value = ""; }} /></label>
      <Button
        onClick={() => {}}
        size="icon"
        className="shrink-0 rounded-md border hover:bg-muted focus-within:ring-2"
        title="Record voice note"
      >
        <Mic className="size-4" />
        <span className="sr-only">Record voice note</span>
      </Button>
      <VoiceRecorder scope={scope} id={id} onVoiceNote={handleVoiceNote} />
      <Button aria-label="Send message" size="icon" className="shrink-0" disabled={busy || (!text.trim() && !file && !voiceUrl)}><Send className="size-4" /></Button>
    </div>
  </form>;
}
