import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase, getFreshAccessToken } from "@/lib/supabase";
import { readTurnServers } from "@/lib/voice-ice";
import { useAuth } from "@/hooks/useAuth";

type VoiceCallProps = {
  scope: "room" | "dm";
  id: string;
  peerId?: string;
  callId?: string;
  channelName?: string | null;
  callTitle?: string;
  startedAt?: string;
  launchMode?: "outgoing" | "incoming";
  onHangup?: () => void;
};

type Signal = {
  kind: "offer" | "answer" | "ice" | "leave";
  from: string;
  callId: string;
  to?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

const BASE_ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function VoiceCall({ scope, id, peerId, callId, callTitle, onHangup }: VoiceCallProps) {
  const { user } = useAuth();
  const [status, setStatus] = useState("Starting secure call…");
  const [muted, setMuted] = useState(false);
  const [problem, setProblem] = useState("");
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const stopped = useRef(false);
  const onHangupRef = useRef(onHangup);
  onHangupRef.current = onHangup;

  const send = useCallback(async (signal: Omit<Signal, "from" | "callId">) => {
    if (!callId) throw new Error("Missing call identity");
    const { error } = await supabase.rpc("send_voice_call_signal_v1", {
      p_call_id: callId,
      p_signal: signal,
    });
    if (error) throw error;
  }, [callId]);

  const cleanup = useCallback(() => {
    if (stopped.current) return;
    stopped.current = true;
    const peer = peerRef.current;
    peerRef.current = null;
    if (peer) {
      peer.onicecandidate = null;
      peer.ontrack = null;
      peer.onconnectionstatechange = null;
      peer.close();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
      audioRef.current = null;
    }
    if (channelRef.current) void supabase.removeChannel(channelRef.current);
    channelRef.current = null;
    pendingIce.current = [];
  }, []);

  useEffect(() => {
    if (!user?.id || !callId) return;
    stopped.current = false;
    let mounted = true;
    let peer: RTCPeerConnection | null = null;
    let handling = Promise.resolve();

    const start = async () => {
      try {
        if (scope !== "dm" || !peerId) throw new Error("Only one-to-one voice calls are enabled in this recovery build.");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const token = await getFreshAccessToken();
        if (!token) throw new Error("Your session has expired. Sign in again.");
        const response = await fetch(`/api/voice/turn?callId=${encodeURIComponent(callId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Secure relay configuration is unavailable.");
        const turnServers = readTurnServers(await response.json());
        if (!mounted) return;

        peer = new RTCPeerConnection({ iceServers: [...BASE_ICE_SERVERS, ...turnServers] });
        peerRef.current = peer;
        stream.getTracks().forEach((track) => peer!.addTrack(track, stream));
        peer.onicecandidate = (event) => {
          if (event.candidate && mounted) {
            void send({ kind: "ice", to: peerId, candidate: event.candidate.toJSON() }).catch(() => {
              if (mounted) setProblem("A network candidate could not be sent.");
            });
          }
        };
        peer.ontrack = (event) => {
          if (!mounted) return;
          if (!audioRef.current) {
            audioRef.current = new Audio();
            audioRef.current.autoplay = true;
            audioRef.current.muted = false;
          }
          audioRef.current.srcObject = event.streams[0] || new MediaStream([event.track]);
          void audioRef.current.play().catch(() => setProblem("Tap the call controls to enable audio playback."));
        };
        peer.onconnectionstatechange = () => {
          if (!mounted) return;
          if (peer?.connectionState === "connected") setStatus("Connected");
          if (peer?.connectionState === "failed" || peer?.connectionState === "closed") {
            setStatus("Call connection ended");
            void supabase.rpc("end_dm_voice_call", { p_call_id: callId });
            cleanup();
            onHangupRef.current?.();
          }
        };
        const channel = supabase.channel(`voice-call:dm:${id}`, {
          config: { private: true, broadcast: { self: false, ack: true } },
        });
        channelRef.current = channel;
        channel.on("broadcast", { event: "call_signal" }, ({ payload }: { payload?: Signal }) => {
          const signal = payload;
          if (!mounted || !signal || signal.from === user.id || signal.callId !== callId
            || (signal.to && signal.to !== user.id)) return;
          handling = handling.then(async () => {
            if (!peer || !mounted) return;
            if (signal.kind === "leave") {
              setStatus("The other person left the call");
              cleanup();
              onHangupRef.current?.();
            } else if (signal.kind === "offer" && signal.sdp) {
              await peer.setRemoteDescription(signal.sdp);
              for (const candidate of pendingIce.current.splice(0)) await peer.addIceCandidate(candidate);
              const answer = await peer.createAnswer();
              await peer.setLocalDescription(answer);
              if (peer.localDescription) await send({ kind: "answer", to: signal.from, sdp: peer.localDescription });
            } else if (signal.kind === "answer" && signal.sdp && peer.signalingState === "have-local-offer") {
              await peer.setRemoteDescription(signal.sdp);
              for (const candidate of pendingIce.current.splice(0)) await peer.addIceCandidate(candidate);
            } else if (signal.kind === "ice" && signal.candidate) {
              if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
              else pendingIce.current.push(signal.candidate);
            }
          }).catch(() => { if (mounted) setProblem("Secure call negotiation failed."); });
        });
        channel.subscribe(async (state) => {
          if (!mounted || state !== "SUBSCRIBED") {
            if (mounted && (state === "CHANNEL_ERROR" || state === "TIMED_OUT")) setProblem("Could not connect to secure call signaling.");
            return;
          }
          setStatus("Connecting audio…");
          if (peerId && user.id.localeCompare(peerId) < 0) {
            const offer = await peer!.createOffer();
            await peer!.setLocalDescription(offer);
            if (peer!.localDescription) await send({ kind: "offer", to: peerId, sdp: peer!.localDescription });
          }
        });
      } catch (error) {
        if (mounted) {
          setStatus("Call could not start");
          setProblem(error instanceof Error ? error.message : "Could not access the microphone.");
          void supabase.rpc("end_dm_voice_call", { p_call_id: callId });
        }
        cleanup();
      }
    };

    void start();
    return () => {
      mounted = false;
      cleanup();
    };
  }, [callId, cleanup, id, peerId, scope, send, user?.id]);

  const hangup = async () => {
    if (callId) await supabase.rpc("end_dm_voice_call", { p_call_id: callId });
    try {
      await send({ kind: "leave" });
    } catch {
      // The call may have already ended; local media still must be released.
    }
    cleanup();
    onHangupRef.current?.();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-orange-500/20 bg-card p-4" aria-label="One-to-one voice call">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{callTitle || "Direct voice call"}</p>
        <p className="text-xs text-muted-foreground">{status}</p>
        {problem && <p role="alert" className="mt-2 text-xs text-destructive">{problem}</p>}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="icon" aria-label={muted ? "Unmute microphone" : "Mute microphone"} onClick={toggleMute}><>{muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</></Button>
        <Button type="button" variant="destructive" size="icon" aria-label="End call" onClick={() => void hangup()}><PhoneOff className="size-4" /></Button>
      </div>
    </section>
  );
}
