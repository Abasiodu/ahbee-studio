import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Pause, Volume2, VolumeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

type VoiceNotePlayerProps = {
  voiceUrl: string;
  duration: number;
  className?: string;
};

export function VoiceNotePlayer({ voiceUrl, duration, className }: VoiceNotePlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const audio = new Audio(voiceUrl);
    audio.preload = "metadata";
    audioRef.current = audio;
    setIsPlaying(false);
    setCurrentTime(0);
    setError("");
    audio.onloadedmetadata = () => setCurrentTime(0);
    audio.onended = () => {
      setIsPlaying(false);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
    audio.onerror = () => {
      setError("Could not load voice note.");
      setIsPlaying(false);
    };

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [voiceUrl]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }

    audio.play().then(() => {
      setIsPlaying(true);
      const update = () => {
        if (audioRef.current !== audio || audio.paused) return;
        setCurrentTime(audio.currentTime);
        rafRef.current = requestAnimationFrame(update);
      };
      rafRef.current = requestAnimationFrame(update);
    }).catch(() => setError("Could not play voice note."));
  }, [isPlaying]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, "0")}`;
  };

  return (
    <div className={`flex items-center gap-2 rounded-xl border bg-muted px-3 py-2 ${className ?? ""}`}>
      {error ? (
        <span role="alert" className="text-xs text-destructive">{error}</span>
      ) : (
        <>
          <Button onClick={togglePlay} variant="ghost" size="icon" className="size-10 shrink-0 rounded-full" aria-label={isPlaying ? "Pause voice note" : "Play voice note"}>
            {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
          </Button>
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
              <span>{formatTime(currentTime)}</span>
              <span className="text-muted-foreground">/</span>
              <span>{formatTime(duration)}</span>
            </div>
            <input
              type="range"
              min="0"
              max={Math.max(duration, 1)}
              value={Math.min(currentTime, Math.max(duration, 1))}
              step="1"
              aria-label="Voice note position"
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-stone-500 accent-orange-500"
              onChange={(event) => {
                const value = Number(event.target.value);
                setCurrentTime(value);
                if (audioRef.current) audioRef.current.currentTime = value;
              }}
            />
          </div>
          <Button
            onClick={() => {
              const next = volume === 0 ? 1 : 0;
              setVolume(next);
              if (audioRef.current) audioRef.current.volume = next;
            }}
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 rounded-full"
            aria-label={volume === 0 ? "Enable voice note audio" : "Mute voice note audio"}
          >
            {volume === 0 ? <VolumeOff className="size-4" /> : <Volume2 className="size-4" />}
          </Button>
        </>
      )}
    </div>
  );
}
