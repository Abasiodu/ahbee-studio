import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase, getFreshAccessToken } from "@/lib/supabase";
import { flushRemoteCandidates, readTurnServers } from "@/lib/voice-ice";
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
  callId?: string;
  to?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

const STUN_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export function VoiceCall({ scope, id, callId, channelName, callTitle, startedAt, launchMode, onHangup }: VoiceCallProps) {
  const { user } = useAuth();
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState("Connecting to call…");
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [turnWarning, setTurnWarning] = useState<string | null>(null);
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

  const sendSignal = useCallback(async (signal: Omit<CallSignal, "from" | "callId">) => {
    if (!channelRef.current || !user?.id || !callId) throw new Error("Call signaling is not ready.");
    const result = await channelRef.current.send({ type: "broadcast", event: "call_signal", payload: { ...signal, from: user.id, callId } });
    if (result !== "ok") throw new Error(`Could not deliver ${signal.kind} call signal (${result}).`);
  }, [callId, user?.id]);

  const closePeer = useCallback((peerId: string) => {
    const statsTimer = statsTimers.current.get(peerId);
    if (statsTimer !== undefined) window.clearInterval(statsTimer);
    statsTimers.current.delete(peerId);
    const peer = peers.current.get(peerId);
    peers.current.delete(peerId);
    if (peer) {
      peer.onconnectionstatechange = null;
      peer.onicecandidate = null;
      peer.oniceconnectionstatechange = null;
      peer.onicegatheringstatechange = null;
      peer.ontrack = null;
      peer.close();
    }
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
      const peer = new RTCPeerConnection({ iceServers: iceServers.current });
      peers.current.set(peerId, peer);
      peer.onicecandidate = (event) => {
        if (event.candidate) void sendSignal({ kind: "ice", to: peerId, candidate: event.candidate.toJSON() })
          .then(() => setDiagnostics((items) => [...items.slice(-7), "ICE candidate sent"]))
          .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not send an ICE candidate."));
      };
      peer.onicegatheringstatechange = () => setDiagnostics((items) => [...items.slice(-7), `ICE gathering: ${peer.iceGatheringState}`]);
      peer.oniceconnectionstatechange = () => {
        setDiagnostics((items) => [...items.slice(-7), `ICE connection: ${peer.iceConnectionState}`]);
        if (peer.iceConnectionState === "failed") setStatus("ICE connection failed. Check your network connection.");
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
          setStatus("Call connection failed. Check your network connection.");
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
          if (peers.current.get(peerId) !== peer) return;
          setAudioPlaybackBlocked(false);
          setDiagnostics((items) => [...items.slice(-7), "Remote audio playback started"]);
        }).catch(() => {
          if (peers.current.get(peerId) !== peer) return;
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
            `Playback: ${audio ? `${audio.paused ? "paused" : "playing"}, ${audio.muted ? "muted" : "unmuted"}` : "no audio element"}`,
          ];
          setDiagnostics(lines);
        }).catch(() => undefined);
      }, 1500);
      statsTimers.current.set(peerId, statsTimer);
      if (makeOffer) {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        if (peers.current.get(peerId) !== peer) return null;
        await sendSignal({ kind: "offer", to: peerId, sdp: peer.localDescription || undefined });
        setDiagnostics((items) => [...items.slice(-7), "Offer sent"]);
      }
      return peer;
    })();

    creatingPeers.current.set(peerId, creation);
    try {
      return await creation;
    } catch (error) {
      if (creatingPeers.current.get(peerId) === creation) closePeer(peerId);
      throw error;
    } finally {
      if (creatingPeers.current.get(peerId) === creation) creatingPeers.current.delete(peerId);
    }
  }, [closePeer, sendSignal]);

  const applyQueuedIce = useCallback(async (peerId: string, peer: RTCPeerConnection) => {
    const { applied, failed } = await flushRemoteCandidates(peer, pendingCandidates.current, peerId);
    if (applied || failed) {
      setDiagnostics((items) => [...items.slice(-7), `Queued ICE: ${applied} applied, ${failed} rejected`]);
    }
  }, []);

  const handleSignal = useCallback(async (signal: CallSignal) => {
    if (!user?.id || signal.from === user.id || signal.callId !== callId) return;
    if (signal.kind === "leave") {
      closePeer(signal.from);
      return;
    }
    if (signal.to && signal.to !== user.id) return;
    if (signal.kind === "offer" && signal.sdp) {
      const peer = await createPeer(signal.from, false);
      if (!peer) return;
      await peer.setRemoteDescription(signal.sdp);
      await applyQueuedIce(signal.from, peer);
      if (peers.current.get(signal.from) !== peer) return;
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      if (peers.current.get(signal.from) !== peer) return;
      await sendSignal({ kind: "answer", to: signal.from, sdp: peer.localDescription || undefined });
      setDiagnostics((items) => [...items.slice(-7), "Answer sent"]);
    } else if (signal.kind === "answer" && signal.sdp) {
      const peer = peers.current.get(signal.from);
      if (peer?.signalingState === "have-local-offer") {
        await peer.setRemoteDescription(signal.sdp);
        await applyQueuedIce(signal.from, peer);
        setDiagnostics((items) => [...items.slice(-7), "Answer received"]);
      }
    } else if (signal.kind === "ice" && signal.candidate) {
      const peer = peers.current.get(signal.from);
      if (peer?.remoteDescription) await peer.addIceCandidate(signal.candidate);
      else pendingCandidates.current.set(signal.from, [...(pendingCandidates.current.get(signal.from) || []), signal.candidate]);
      setDiagnostics((items) => [...items.slice(-7), peer?.remoteDescription ? "ICE candidate received and applied" : "ICE candidate queued pending remote description"]);
    } else if (signal.kind === "join" && user.id.localeCompare(signal.from) < 0) {
      await createPeer(signal.from, true);
    }
  }, [applyQueuedIce, callId, closePeer, createPeer, sendSignal, user?.id]);

  useEffect(() => {
    if (!user?.id || !callId) return;
    let mounted = true;
    let callChannel: ReturnType<typeof supabase.channel> | null = null;
    let stateChannel: ReturnType<typeof supabase.channel> | null = null;
    let timer: number | undefined;
    const abort = new AbortController();
    const signalQueues = new Map<string, Promise<void>>();
    iceServers.current = STUN_SERVERS;
    setTurnWarning(null);

    const loadIceServers = async () => {
      let timeout: number | undefined;
      try {
        const token = await getFreshAccessToken();
        if (!token || abort.signal.aborted) throw new Error("Session unavailable");
        timeout = window.setTimeout(() => abort.abort(), 6000);
        const response = await fetch(`/api/voice/turn?callId=${encodeURIComponent(callId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: abort.signal,
        });
        if (!response.ok) throw new Error(`TURN endpoint returned HTTP ${response.status}`);
        const configured = readTurnServers(await response.json());
        if (!mounted) return;
        if (configured.length) {
          iceServers.current = [...STUN_SERVERS, ...configured];
          setTurnWarning(null);
        } else {
          setTurnWarning("TURN is not configured. Some networks may block direct audio.");
        }
      } catch {
        if (mounted) setTurnWarning("TURN credentials unavailable. Attempting direct audio.");
      } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
      }
    };

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStream.current = stream;
        const microphoneTracks = stream.getAudioTracks();
        if (!microphoneTracks.length) {
          stream.getTracks().forEach((track) => track.stop());
          localStream.current = null;
          throw new Error("Microphone access did not provide an audio track.");
        }
        setDiagnostics((items) => [...items, `Microphone granted; ${microphoneTracks.length} audio track(s), ${microphoneTracks[0].readyState}`]);
        await loadIceServers();
        if (!mounted || localStream.current !== stream) return;
        setStatus("Waiting for other participants…");

        const topic = scope === "room" ? `voice-call:room:${id}` : `voice-call:dm:${id}`;
        callChannel = supabase.channel(topic, { config: { private: true, presence: { key: user.id }, broadcast: { self: false, ack: true } } });
        channelRef.current = callChannel;
        callChannel.on("broadcast", { event: "call_signal" }, (message: { payload?: CallSignal }) => {
          const signal = message.payload;
          if (!mounted || !signal || typeof signal.from !== "string" || signal.from === user.id
            || signal.callId !== callId || (signal.to && signal.to !== user.id)) return;
          // Serialize SDP and trickle-ICE for each sender; separate peers remain independent.
          const previous = signalQueues.get(signal.from) || Promise.resolve();
          const next = previous.then(async () => {
            if (mounted && localStream.current) await handleSignal(signal);
          }).catch((error: unknown) => {
            if (mounted) setStatus(error instanceof Error ? error.message : "Could not complete the audio connection negotiation.");
          });
          signalQueues.set(signal.from, next);
          void next.then(() => {
            if (signalQueues.get(signal.from) === next) signalQueues.delete(signal.from);
          });
        });
        callChannel.on("presence", { event: "sync" }, () => {
          if (!mounted || !localStream.current) return;
          const others = Object.keys(callChannel?.presenceState() || {}).filter((id) => id !== user.id);
          const mediaConnected = [...peers.current.values()].some((peer) => peer.connectionState === "connected");
          if (others.length && !mediaConnected) setStatus("Connected to call · waiting for audio");
          for (const peerId of others) {
            if (user.id.localeCompare(peerId) < 0) {
              void createPeer(peerId, true).catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not start the audio connection."));
            }
          }
        });
        callChannel.subscribe(async (channelStatus) => {
          if (!mounted || !localStream.current) return;
          if (channelStatus !== "SUBSCRIBED") {
            if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") setStatus("Could not connect to the secure call channel.");
            return;
          }
          try {
            const tracked = await callChannel?.track({ user_id: user.id });
            if (!mounted) return;
            if (tracked !== "ok") throw new Error("Could not announce call presence.");
            await sendSignal({ kind: "join" });
          } catch (error) {
            if (mounted && localStream.current) setStatus(error instanceof Error ? error.message : "Could not announce participation in the call.");
          }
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
      abort.abort();
      signalQueues.clear();
      if (timer !== undefined) window.clearInterval(timer);
      localStream.current?.getTracks().forEach((track) => track.stop());
      localStream.current = null;
      pendingCandidates.current.clear();
      statsTimers.current.forEach((statsTimer) => window.clearInterval(statsTimer));
      statsTimers.current.clear();
      [...peers.current.keys()].forEach(closePeer);
      creatingPeers.current.clear();
      audioElements.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
      audioElements.current.clear();
      if (callChannel) void supabase.removeChannel(callChannel);
      if (stateChannel) void supabase.removeChannel(stateChannel);
      channelRef.current = null;
    };
  }, [callId, closePeer, createPeer, handleSignal, id, launchMode, scope, sendSignal, startedAt, user?.id]);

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
    if (sendLeave) {
      try {
        await sendSignal({ kind: "leave" });
      } catch {
        // An already-ended channel must not prevent local microphone cleanup.
      }
    }
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    [...peers.current.keys()].forEach(closePeer);
    creatingPeers.current.clear();
    pendingCandidates.current.clear();
    setStatus("Call ended");
    audioElements.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
    audioElements.current.clear();
    return true;
  }, [admin, callId, closePeer, scope, sendSignal]);

  const enableRemoteAudio = async () => {
    try {
      await Promise.all([...audioElements.current.values()].map((audio) => audio.play()));
      setAudioPlaybackBlocked(false);
      if ([...peers.current.values()].some((peer) => peer.connectionState === "connected")) setStatus("Connected");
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
      {turnWarning && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-muted-foreground">{turnWarning}</p>}
      {audioPlaybackBlocked && <Button type="button" size="sm" variant="outline" onClick={() => void enableRemoteAudio()}>Enable call audio</Button>}
      {diagnostics.length > 0 && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Connection diagnostics</summary><ul className="mt-1 space-y-0.5">{diagnostics.slice(-8).map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}</ul></details>}
    </section>
  );
}
