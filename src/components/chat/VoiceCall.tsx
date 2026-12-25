"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { isChatAdmin } from "@/lib/chat";

type VoiceCallProps = {
  scope: "room" | "dm";
  id: string;
  callId?: string;
  launchMode?: "outgoing" | "incoming";
};

export function VoiceCall({ scope, id, callId }: VoiceCallProps) {
  const timerRef = useRef<number | undefined>(undefined);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [admin, setAdmin] = useState(false);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    let activeStream: MediaStream | null = null;
    let timer: number | undefined;
    let mounted = true;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Microphone access is not available in this browser.");
        return;
      }
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!mounted) {
          activeStream.getTracks().forEach((track) => track.stop());
          return;
        }
        setStream(activeStream);
        setJoined(true);
        timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
        timerRef.current = timer;
      } catch {
        setError("Allow microphone access to join the voice call.");
      }
    };

    void start();
    void isChatAdmin().then((value) => { if (mounted) setAdmin(value); }).catch(() => undefined);
    return () => {
      mounted = false;
      if (timer !== undefined) window.clearInterval(timer);
      timerRef.current = undefined;
      activeStream?.getTracks().forEach((track) => track.stop());
    };
  }, [scope, id]);

  const endCall = async () => {
    if (timerRef.current !== undefined) window.clearInterval(timerRef.current);
    timerRef.current = undefined;
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
    setJoined(false);
    if (scope === "room" && admin && callId) {
      await supabase.from("call_history").update({ status: "ended", ended_at: new Date().toISOString(), duration_seconds: elapsed }).eq("id", callId).eq("status", "ongoing");
    }
  };

  const toggleMute = () => {
    stream?.getAudioTracks().forEach((track) => { track.enabled = muted; });
    setMuted((value) => !value);
  };

  const time = `${Math.floor(elapsed / 60).toString().padStart(2, "0")}:${(elapsed % 60).toString().padStart(2, "0")}`;
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border border-orange-200 bg-orange-50 p-5 text-center" aria-label="Voice call">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-orange-500 text-white"><Volume2 className="h-6 w-6" /></div>
      <div><p className="font-semibold">Voice call</p><p className="text-sm text-muted-foreground">{error || (joined ? `Microphone ready · ${time}` : "Connecting…")}</p></div>
      <div className="flex gap-3">
        <Button variant="outline" size="icon" aria-label={muted ? "Unmute microphone" : "Mute microphone"} disabled={!stream} onClick={toggleMute}>{muted ? <MicOff /> : <Mic />}</Button>
        <Button variant="destructive" size="icon" aria-label={admin ? "End call" : "Leave call"} onClick={() => void endCall()}><PhoneOff /></Button>
      </div>
    </section>
  );
}
