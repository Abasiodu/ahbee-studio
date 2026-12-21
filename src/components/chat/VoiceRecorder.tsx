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
  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);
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
    setAudioChunks([]);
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
        setAudioChunks((prev) => [...prev, event.data]);
      }
    };

    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      const blob = new Blob(audioChunks, { type: "audio/webm" });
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
    if (!audioRef.current) {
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
    setAudioChunks([]);
    setDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
    }
    if (recordingUrl) URL.revokeObjectURL(recordingUrl);
  };

  const uploadAndSend = async () => {
    if (!recordingUrl || !audioRef.current) return;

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

      // Ensure the voice-notes bucket exists
      const { error: bucketError } = await supabase.storage
        .from("voice-notes")
        .upload(path, file, { cacheControl: "3600", upsert: false });

      if (bucketError) {
        // Try creating the bucket if it doesn't exist
        const { error: createError } = await supabase.storage.createBucket(
          "voice-notes",
          { public: false }
        );
        if (createError) {
          throw new Error(
            "Voice note storage is not configured. Please contact the administrator."
          );
        }
        const { error: retryError } = await supabase.storage
          .from("voice-notes")
          .upload(path, file, { cacheControl: "3600", upsert: false });
        if (retryError) throw retryError;
      }

      const { data: urlData } = await supabase.storage
        .from("voice-notes")
        .createSignedUrl(path, 3600);

      if (!urlData?.signedUrl) throw new Error("Could not get voice note URL.");

      await onVoiceNote(urlData.signedUrl, duration);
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
    <div className="space-y-2">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {isIdle ? (
        <Button
          onClick={startRecording}
          disabled={uploading}
          className="w-full flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white"
        >
          <Mic className="size-4" /> Record voice note
        </Button>
      ) : isRecording ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Recording…</span>
            <span className="text-sm font-mono text-orange-600">
              {Math.floor(duration / 60)}
              :
              {String(duration % 60).padStart(2, "0")}
            </span>
          </div>
          <Button
            onClick={stopRecording}
            className="w-full flex items-center justify-center gap-2 bg-destructive hover:bg-destructive/90 text-white"
          >
            <StopCircle className="size-4" /> Stop recording
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Voice note preview</span>
            <span className="text-sm font-mono text-muted-foreground">
              {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={isPreviewing ? pausePreview : playPreview}
              size="icon"
              className="shrink-0"
            >
              {isPreviewing ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </Button>
            <Button
              onClick={deleteRecording}
              variant="outline"
              size="icon"
              className="shrink-0 text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
            <Button
              onClick={uploadAndSend}
              disabled={uploading}
              className="flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white"
            >
              {uploading ? (
                <Loader2 className="size-4" />
              ) : (
                <Send className="size-4" />
              )}
              <span>Send</span>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
