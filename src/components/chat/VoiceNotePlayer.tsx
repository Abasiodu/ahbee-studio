"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Play, Pause, Volume2, VolumeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

type VoiceNotePlayerProps = {
  voiceUrl: string;
  duration: number;
  className?: string;
};

export function VoiceNotePlayer({
  voiceUrl,
  duration,
  className,
}: VoiceNotePlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [error, setError] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio(voiceUrl);
      audioRef.current.onloadedmetadata = () => {
        setCurrentTime(0);
      };
      audioRef.current.onended = () => {
        setIsPlaying(false);
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
      audioRef.current.onerror = () => {
        setError("Could not load voice note.");
        setIsPlaying(false);
      };
    }

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioRef.current?.pause();
      audioRef.current.src = "";
    };
  }, [voiceUrl]);

  const togglePlay = useCallback(() => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    } else {
      audioRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
          rafRef.current = requestAnimationFrame(function loop() {
            setCurrentTime(audioRef.current!.currentTime);
            rafRef.current = requestAnimationFrame(loop);
          });
        })
        .catch(() => setError("Could not play voice note."));
    }
  }, [isPlaying]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, "0")}`;
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className={`flex items-center gap-2 rounded-xl border bg-muted px-3 py-2 ${className}`}>
      {error ? (
        <span className="text-xs text-destructive">{error}</span>
      ) : (
        <>
          <Button
            onClick={togglePlay}
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
          >
            {isPlaying ? (
              <Pause className="size-4" />
            ) : (
              <Play className="size-4" />
            )}
          </Button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
              <span>{formatTime(currentTime)}</span>
              <span className="text-stone-400">/</span>
              <span>{formatTime(duration)}</span>
            </div>
            <input
              type="range"
              min="0"
              max={Math.max(duration, 1)}
              value={currentTime}
              step="1"
              className="w-full h-1.5 bg-stone-500 rounded-lg appearance-none cursor-pointer accent-orange-500"
              onChange={(e) => {
                const val = Number(e.target.value);
                setCurrentTime(val);
                if (audioRef.current) audioRef.current.currentTime = val;
              }}
            />
          </div>
          <Button
            onClick={() => {
              const newVol = volume === 0 ? 1 : 0;
              setVolume(newVol);
              if (audioRef.current) audioRef.current.volume = newVol;
            }}
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
          >
            {volume === 0 ? <VolumeOff className="size-4" /> : <Volume2 className="size-4" />}
          </Button>
        </>
      )}
    </div>
  );
}
