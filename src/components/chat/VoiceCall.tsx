import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase, getFreshAccessToken } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { isChatAdmin } from "@/lib/chat";

type VoiceCallProps = {
  scope: "room" | "dm";
  id: string;
  callId?: string;
  channelName?: string | null;
  callTitle?: string;
  startedAt?: string;
  launchMode?: "outgoing" | "incoming";
  onHangup?: () => void;
};

type CallSignal = {
  kind: "join" | "offer" | "answer" | "ice" | "leave";
  from: string;
  to?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

const STUN_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

function isValidIceUrl(value: string) {
  if (!/^(stun|stuns|turn|turns):/i.test(value)) return false;
  try {
    const url = new URL(`https://${value.replace(/^(stun|stuns|turn|turns):/i, "")}`);
    return Boolean(url.hostname) && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function hasValidTurnServers(value: unknown): value is RTCIceServer[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  let hasTurnServer = false;
  const valid = value.every((server) => {
    if (!server || typeof server !== "object") return false;
    const item = server as RTCIceServer;
    const urls = Array.isArray(item.urls) ? item.urls : [item.urls];
    if (!urls.length || !urls.every((url) => typeof url === "string" && isValidIceUrl(url))) return false;
    if (!urls.some((url) => /^(turn|turns):/i.test(url))) return true;
    if (typeof item.username !== "string" || !item.username.length
      || typeof item.credential !== "string" || !item.credential.length) return false;
    hasTurnServer = true;
    return true;
  });
  return valid && hasTurnServer;
}

async function requestTurnIceServers(callId: string) {
  try {
    const token = await getFreshAccessToken();
    if (!token) return null;
    const response = await fetch(`/api/voice/turn?callId=${encodeURIComponent(callId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const result = await response.json() as { iceServers?: unknown; turnConfigured?: boolean };
    return result.turnConfigured === true && hasValidTurnServers(result.iceServers) ? result.iceServers : null;
  } catch {
    return null;
  }
}

export function VoiceCall({ scope, id, callId, channelName, callTitle, startedAt, launchMode, onHangup }: VoiceCallProps) {
  const { user } = useAuth();
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState("Connecting to call…");
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [turnWarning, setTurnWarning] = useState<"not-configured" | "unavailable" | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [admin, setAdmin] = useState(false);
  const localStream = useRef<MediaStream | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const peers = useRef(new Map<string, RTCPeerConnection>());
  const creatingPeers = useRef(new Map<string, Promise<RTCPeerConnection | null>>());
  const audioElements = useRef(new Map<string, HTMLAudioElement>());
  const statsTimers = useRef(new Map<string, number>());
  const pendingCandidates = useRef(new Map<string, RTCIceCandidateInit[]>());
  const iceServers = useRef<RTCIceServer[]>(STUN_SERVERS);

  const sendSignal = useCallback(async (signal: Omit<CallSignal, "from">) => {
    if (!channelRef.current || !user?.id) return;
    await channelRef.current.send({ type: "broadcast", event: "call_signal", payload: { ...signal, from: user.id } });
  }, [user?.id]);

  const closePeer = useCallback((peerId: string) => {
    const statsTimer = statsTimers.current.get(peerId);
    if (statsTimer !== undefined) window.clearInterval(statsTimer);
    statsTimers.current.delete(peerId);
    peers.current.get(peerId)?.close();
    peers.current.delete(peerId);
    const audio = audioElements.current.get(peerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audioElements.current.delete(peerId);
    }
    pendingCandidates.current.delete(peerId);
  }, []);

  const createPeer = useCallback(async (peerId: string, makeOffer: boolean) => {
    if (!localStream.current) return null;
    const existing = peers.current.get(peerId);
    if (existing) return existing;
    const pending = creatingPeers.current.get(peerId);
    if (pending) return pending;

    const creation = (async () => {
      if (callId) {
        const freshIceServers = await requestTurnIceServers(callId);
        if (freshIceServers) {
          iceServers.current = [...STUN_SERVERS, ...freshIceServers];
          setTurnWarning(null);
          setDiagnostics((items) => [...items, "TURN credentials received"]);
        } else {
          setTurnWarning("unavailable");
          setDiagnostics((items) => [...items, "TURN credentials unavailable; attempting STUN/direct fallback"]);
        }
      }
      const peer = new RTCPeerConnection({ iceServers: iceServers.current });
      if (hasValidTurnServers(iceServers.current)) setDiagnostics((items) => [...items.slice(-7), "TURN ICE servers accepted by peer configuration"]);
      peers.current.set(peerId, peer);
      peer.onicecandidate = (event) => {
        if (event.candidate) void sendSignal({ kind: "ice", to: peerId, candidate: event.candidate.toJSON() })
          .then(() => setDiagnostics((items) => [...items.slice(-7), "ICE candidate sent"]))
          .catch(() => setStatus("Could not send an ICE candidate."));
      };
      peer.onicegatheringstatechange = () => setDiagnostics((items) => [...items.slice(-7), `ICE gathering: ${peer.iceGatheringState}`]);
      peer.oniceconnectionstatechange = () => {
        setDiagnostics((items) => [...items.slice(-7), `ICE connection: ${peer.iceConnectionState}`]);
        if (peer.iceConnectionState === "failed") setStatus("ICE connection failed. Check your network or TURN availability.");
        void peer.getStats().then((report) => {
          report.forEach((stat: any) => {
            if (stat.type === "candidate-pair" && (stat.selected || stat.nominated && stat.state === "succeeded")) {
              const local = report.get(stat.localCandidateId) as any;
              const remote = report.get(stat.remoteCandidateId) as any;
              setDiagnostics((items) => [...items.slice(-7), `Route selected: ${local?.candidateType || "unknown"} → ${remote?.candidateType || "unknown"}`]);
            }
          });
        }).catch(() => undefined);
      };
      localStream.current?.getTracks().forEach((track) => {
        peer.addTrack(track, localStream.current!);
        setDiagnostics((items) => [...items.slice(-7), `Microphone track added (${track.readyState}, enabled: ${track.enabled})`]);
      });
      peer.onconnectionstatechange = () => {
        setDiagnostics((items) => [...items.slice(-7), `Peer connection: ${peer.connectionState}`]);
        if (peer.connectionState === "connected") setStatus("Connected");
        if (peer.connectionState === "failed") {
          setStatus("Call connection failed. Check your network or TURN availability.");
          closePeer(peerId);
        }
        if (peer.connectionState === "closed") closePeer(peerId);
      };
      peer.ontrack = (event) => {
        setDiagnostics((items) => [...items.slice(-7), `Remote ${event.track.kind} track received (${event.track.readyState})`]);
        const stream = event.streams[0] || new MediaStream([event.track]);
        let audio = audioElements.current.get(peerId);
        if (!audio) {
          audio = new Audio();
          audio.autoplay = true;
          audio.muted = false;
          audio.volume = 1;
          audioElements.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        void audio.play().then(() => {
          setAudioPlaybackBlocked(false);
          setDiagnostics((items) => [...items.slice(-7), "Remote audio playback started"]);
        }).catch(() => {
          setAudioPlaybackBlocked(true);
          setStatus("Call connected. Audio playback needs your permission.");
          setDiagnostics((items) => [...items.slice(-7), "Remote audio playback blocked"]);
        });
      };
      const statsTimer = window.setInterval(() => {
        void peer.getStats().then((report) => {
          let sent = 0;
          let received = 0;
          let route = "unselected";
          report.forEach((stat: any) => {
            if ((stat.type === "outbound-rtp" || stat.type === "inbound-rtp")
              && (stat.kind === "audio" || stat.mediaType === "audio")) {
              if (stat.type === "outbound-rtp") sent += stat.bytesSent || 0;
              if (stat.type === "inbound-rtp") received += stat.bytesReceived || 0;
            }
            if (stat.type === "candidate-pair" && (stat.selected || stat.nominated && stat.state === "succeeded")) {
              const local = report.get(stat.localCandidateId) as any;
              const remote = report.get(stat.remoteCandidateId) as any;
              route = `${local?.candidateType || "unknown"} → ${remote?.candidateType || "unknown"}`;
            }
          });
          const localTrack = localStream.current?.getAudioTracks()[0];
          const remoteTrack = audioElements.current.get(peerId)?.srcObject instanceof MediaStream
            ? (audioElements.current.get(peerId)?.srcObject as MediaStream).getAudioTracks()[0]
            : undefined;
          const audio = audioElements.current.get(peerId);
          const lines = [
            `Local mic: ${localTrack?.readyState || "missing"}, ${localTrack?.enabled ? "enabled" : "disabled"}`,
            `Remote audio: ${remoteTrack ? `${remoteTrack.readyState}, ${remoteTrack.muted ? "muted" : "unmuted"}` : "not received"}`,
            `Audio bytes: sent ${sent} · received ${received}`,
            `ICE: ${peer.iceConnectionState} · selected candidate pair: ${route}`,
            `TURN: ${hasValidTurnServers(iceServers.current) ? "credentials configured" : "not available"}`,
            `Playback: ${audio ? `${audio.paused ? "paused" : "playing"}, ${audio.muted ? "muted" : "unmuted"}` : "no audio element"}`,
          ];
          setDiagnostics(lines);
        }).catch(() => undefined);
      }, 1500);
      statsTimers.current.set(peerId, statsTimer);
      if (makeOffer) {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        await sendSignal({ kind: "offer", to: peerId, sdp: peer.localDescription || undefined });
        setDiagnostics((items) => [...items.slice(-7), "Offer sent"]);
      }
      return peer;
    })();

    creatingPeers.current.set(peerId, creation);
    try {
      return await creation;
    } finally {
      if (creatingPeers.current.get(peerId) === creation) creatingPeers.current.delete(peerId);
    }
  }, [callId, closePeer, sendSignal]);

  const handleSignal = useCallback(async (signal: CallSignal) => {
    if (!user?.id || signal.from === user.id) return;
    if (signal.kind === "leave") {
      closePeer(signal.from);
      return;
    }
    if (signal.to && signal.to !== user.id) return;
    if (signal.kind === "offer" && signal.sdp) {
      const peer = await createPeer(signal.from, false);
      if (!peer) return;
      await peer.setRemoteDescription(signal.sdp);
      const queued = pendingCandidates.current.get(signal.from) || [];
      for (const candidate of queued) await peer.addIceCandidate(candidate);
      if (queued.length) setDiagnostics((items) => [...items.slice(-7), `${queued.length} queued ICE candidate(s) applied`]);
      pendingCandidates.current.delete(signal.from);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await sendSignal({ kind: "answer", to: signal.from, sdp: peer.localDescription || undefined });
      setDiagnostics((items) => [...items.slice(-7), "Answer sent"]);
    } else if (signal.kind === "answer" && signal.sdp) {
      const peer = peers.current.get(signal.from);
      if (peer) {
        await peer.setRemoteDescription(signal.sdp);
        setDiagnostics((items) => [...items.slice(-7), "Answer received"]);
      }
    } else if (signal.kind === "ice" && signal.candidate) {
      const peer = peers.current.get(signal.from);
      if (peer?.remoteDescription) await peer.addIceCandidate(signal.candidate);
      else pendingCandidates.current.set(signal.from, [...(pendingCandidates.current.get(signal.from) || []), signal.candidate]);
      setDiagnostics((items) => [...items.slice(-7), peer?.remoteDescription ? "ICE candidate received and applied" : "ICE candidate queued pending remote description"]);
    } else if (signal.kind === "join" && launchMode === "outgoing" && user.id.localeCompare(signal.from) < 0) {
      await createPeer(signal.from, true);
    }
  }, [closePeer, createPeer, launchMode, sendSignal, user?.id]);

  useEffect(() => {
    if (!user?.id || !callId) return;
    let mounted = true;
    let callChannel: ReturnType<typeof supabase.channel> | null = null;
    let stateChannel: ReturnType<typeof supabase.channel> | null = null;
    let timer: number | undefined;

    const start = async () => {
      try {
        localStream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        const microphoneTracks = localStream.current.getAudioTracks();
        if (!microphoneTracks.length) throw new Error("Microphone access did not provide an audio track.");
        setDiagnostics((items) => [...items, `Microphone granted; ${microphoneTracks.length} audio track(s), ${microphoneTracks[0].readyState}`]);
        if (!mounted) return;
        setStatus("Waiting for other participants…");

        const topic = scope === "room" ? `voice-call:room:${id}` : `voice-call:dm:${callId}`;
        callChannel = supabase.channel(topic, { config: { private: true, presence: { key: user.id }, broadcast: { self: false } } });
        channelRef.current = callChannel;
        callChannel.on("broadcast", { event: "call_signal" }, (message: { payload?: CallSignal }) => {
          if (message.payload) void handleSignal(message.payload).catch(() => setStatus("Could not complete the audio connection negotiation."));
        });
        callChannel.on("presence", { event: "sync" }, () => {
          const others = Object.keys(callChannel?.presenceState() || {}).filter((id) => id !== user.id);
          if (others.length) setStatus("Connected to call · waiting for audio");
          if (launchMode === "outgoing") {
            for (const peerId of others) {
              if (user.id.localeCompare(peerId) < 0) {
                void createPeer(peerId, true).catch(() => setStatus("Could not start the audio connection."));
              }
            }
          }
        });
        callChannel.subscribe(async (channelStatus) => {
          if (channelStatus !== "SUBSCRIBED") {
            if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") setStatus("Could not connect to the secure call channel.");
            return;
          }
          await callChannel?.track({ user_id: user.id });
          await sendSignal({ kind: "join" });
        });

        stateChannel = supabase.channel(`voice-call-state:${callId}`);
        stateChannel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "call_history", filter: `id=eq.${callId}` }, (payload: { new: { status?: string } }) => {
          if (payload.new.status !== "ongoing") {
            void stopCall(false);
          }
        }).subscribe();
        const callStartedAt = startedAt ? new Date(startedAt).getTime() : Date.now();
        const updateElapsed = () => setElapsed(Math.max(0, Math.floor((Date.now() - callStartedAt) / 1000)));
        updateElapsed();
        timer = window.setInterval(updateElapsed, 1000);
      } catch (error) {
        if (mounted) setStatus(error instanceof Error ? error.message : "Could not start the voice call.");
      }
    };

    void isChatAdmin().then((value) => { if (mounted) setAdmin(value); }).catch(() => undefined);
    void start();
    return () => {
      mounted = false;
      if (timer !== undefined) window.clearInterval(timer);
      localStream.current?.getTracks().forEach((track) => track.stop());
      statsTimers.current.forEach((statsTimer) => window.clearInterval(statsTimer));
      statsTimers.current.clear();
      peers.current.forEach((peer) => peer.close());
      peers.current.clear();
      creatingPeers.current.clear();
      audioElements.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
      audioElements.current.clear();
      if (callChannel) void supabase.removeChannel(callChannel);
      if (stateChannel) void supabase.removeChannel(stateChannel);
      channelRef.current = null;
    };
  }, [callId, createPeer, handleSignal, id, launchMode, scope, sendSignal, startedAt, user?.id]);

  const stopCall = useCallback(async (sendLeave: boolean) => {
    if (sendLeave && scope === "dm" && callId) {
      const { error } = await supabase.rpc("end_dm_voice_call", { p_call_id: callId });
      if (error) {
        setStatus("Could not end the call.");
        return false;
      }
    }
    if (sendLeave && scope === "room" && admin && callId) {
      const { error } = await supabase.rpc("end_channel_voice_call", { p_call_id: callId });
      if (error) {
        setStatus("Could not end the call.");
        return false;
      }
    }
    if (sendLeave) await sendSignal({ kind: "leave" });
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    peers.current.forEach((peer) => peer.close());
    peers.current.clear();
    audioElements.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
    audioElements.current.clear();
    return true;
  }, [admin, callId, scope, sendSignal]);

  const enableRemoteAudio = async () => {
    try {
      await Promise.all([...audioElements.current.values()].map((audio) => audio.play()));
      setAudioPlaybackBlocked(false);
      setStatus("Connected");
    } catch {
      setAudioPlaybackBlocked(true);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
  };

  const time = `${Math.floor(elapsed / 60).toString().padStart(2, "0")}:${(elapsed % 60).toString().padStart(2, "0")}`;
  if (!user) return null;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-orange-500/20 bg-card p-3" aria-label="Voice call">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-orange-500/10 text-orange-700"><Volume2 className="size-4" /></span>
          <div className="min-w-0"><p className="truncate text-sm font-semibold">{channelName ? `#${channelName}` : callTitle || "Voice call"}</p><p className="text-xs text-muted-foreground">{status}{status === "Connected" ? ` · ${time}` : ""}</p></div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Button type="button" size="icon" variant="outline" aria-label={muted ? "Unmute microphone" : "Mute microphone"} disabled={!localStream.current} onClick={toggleMute}>{muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</Button>
          <Button type="button" size="icon" variant="destructive" aria-label={scope === "dm" ? "End call" : admin ? "End for everyone" : "Leave call"} onClick={async () => { if (await stopCall(true)) onHangup?.(); }}><PhoneOff className="size-4" /></Button>
        </div>
      </div>
      {audioPlaybackBlocked && <Button type="button" size="sm" variant="outline" onClick={() => void enableRemoteAudio()}>Enable call audio</Button>}
      {turnWarning && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-900">{turnWarning === "not-configured" ? "A TURN relay is not configured. Some networks may block direct audio. Set NITRO_TURN_URLS and NITRO_TURN_SHARED_SECRET in Vercel for better connectivity." : "TURN credentials could not be retrieved for this call. Direct audio may still work, but some networks may block it."}</p>}
      {diagnostics.length > 0 && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Connection diagnostics</summary><ul className="mt-1 space-y-0.5">{diagnostics.slice(-8).map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}</ul></details>}
    </section>
  );
}
