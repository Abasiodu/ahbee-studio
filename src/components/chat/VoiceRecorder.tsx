"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  Mic,
  MicOff,
  StopCircle,
  Play,
  Pause,
  Trash2,
  Send,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/ui/use-toast";

type VoiceRecorderProps = {
  scope: "room" | "dm";
  id: string;
  onVoiceNote: (voiceUrl: string, duration: number) => void;
};

export function VoiceRecorder({
  scope,
  id,
  onVoiceNote,
}: VoiceRecorderProps) {
  const { toast } = useToast();
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }
      if (recordingUrl) URL.revokeObjectURL(recordingUrl);
    };
  }, [recordingUrl]);

  const requestMicrophone = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return stream;
    } catch (err: any) {
      setError(
        err.name === "NotAllowedError"
          ? "Microphone access is required to record voice notes."
          : "Could not access the microphone."
      );
      toast({
        title: "Microphone access required",
        description: error,
        variant: "destructive",
      });
      return null;
    }
  }, [toast, error]);

  const startRecording = async () => {
    setError("");
    const stream = await requestMicrophone();
    if (!stream) return;

    const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
    setMediaRecorder(recorder);
    chunksRef.current = [];
    setIsRecording(true);
    setIsPreviewing(false);
    setRecordingUrl(null);
    setDuration(0);

    let seconds = 0;
    timerRef.current = window.setInterval(() => {
      setDuration((d) => d + 1);
      seconds += 1;
    }, 1000);

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      const url = URL.createObjectURL(blob);
      setRecordingUrl(url);
      setIsPreviewing(false);
    };

    recorder.start(100);
  };

  const stopRecording = useCallback(() => {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
    setIsRecording(false);
  }, [mediaRecorder]);

  const playPreview = () => {
    if (!recordingUrl) return;
    setIsPreviewing(true);
    if (!audioRef.current || audioRef.current.src !== recordingUrl) {
      audioRef.current?.pause();
      audioRef.current = new Audio(recordingUrl);
      audioRef.current.onended = () => setIsPreviewing(false);
    }
    audioRef.current.play().catch(() => {});
  };

  const pausePreview = () => {
    setIsPreviewing(false);
    audioRef.current?.pause();
  };

  const deleteRecording = () => {
    setIsPreviewing(false);
    setRecordingUrl(null);
    chunksRef.current = [];
    setDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
    }
    if (recordingUrl) URL.revokeObjectURL(recordingUrl);
  };

  const uploadAndSend = async () => {
    if (!recordingUrl) return;

    setUploading(true);
    setError("");

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sign in again to send a voice note.");

      const arrayBuffer = await fetch(recordingUrl).then((r) => r.arrayBuffer());
      const file = new File([arrayBuffer], `voice-note-${Date.now()}.webm`, {
        type: "audio/webm",
      });

      const path = `${session.user.id}/${scope}/${id}/${crypto.randomUUID()}.webm`;
      const { error: uploadError } = await supabase.storage
        .from("voice-notes")
        .upload(path, file, { contentType: "audio/webm", cacheControl: "3600", upsert: false });
      if (uploadError) throw uploadError;

      await onVoiceNote(path, duration);
      deleteRecording();
    } catch (err: any) {
      setError(err.message || "Could not send voice note.");
      toast({
        title: "Voice note failed",
        description: err.message || "Could not send voice note.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  const isIdle = !isRecording && !recordingUrl && !isPreviewing;

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
      {error && <p role="alert" className="basis-full break-words text-xs text-destructive [overflow-wrap:anywhere]">{error}</p>}
      {isIdle ? (
        <Button type="button" onClick={() => void startRecording()} disabled={uploading} variant="ghost" size="icon" className="size-11 shrink-0 rounded-full text-primary hover:bg-primary/10" aria-label="Record voice note" title="Record voice note">
          <Mic className="size-5" />
        </Button>
      ) : isRecording ? (
        <>
          <span className="px-1 text-right text-xs font-mono text-primary" aria-live="polite">{Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}</span>
          <Button type="button" onClick={stopRecording} variant="destructive" size="icon" className="size-11 shrink-0 rounded-full" aria-label="Stop recording" title="Stop recording">
            <StopCircle className="size-5" />
          </Button>
        </>
      ) : (
        <>
          <span className="sr-only">Voice note preview, {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}</span>
          <Button type="button" onClick={isPreviewing ? pausePreview : playPreview} variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label={isPreviewing ? "Pause voice note" : "Preview voice note"} title={isPreviewing ? "Pause voice note" : "Preview voice note"}>
            {isPreviewing ? <Pause className="size-5" /> : <Play className="size-5" />}
          </Button>
          <Button type="button" onClick={deleteRecording} variant="ghost" size="icon" className="size-11 shrink-0 rounded-full text-destructive" aria-label="Delete voice note" title="Delete voice note">
            <Trash2 className="size-5" />
          </Button>
          <Button type="button" onClick={() => void uploadAndSend()} disabled={uploading} variant="ghost" size="icon" className="size-11 shrink-0 rounded-full text-primary" aria-label={uploading ? "Sending voice note" : "Attach voice note"} title={uploading ? "Sending voice note" : "Attach voice note"}>
            {uploading ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
          </Button>
        </>
      )}
    </div>
  );
}
