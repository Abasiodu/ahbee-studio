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

type DiagnosticState = {
  realtime: string;
  authenticatedIdentity: string;
  activeCallAuthorization: string;
  dmAuthorization: string;
  roomAuthorization: string;
  topic: string;
  presenceTrack: string;
  joinBroadcast: string;
  lastBroadcast: string;
  offersSent: number;
  offersReceived: number;
  offersApplied: number;
  answersSent: number;
  answersReceived: number;
  answersApplied: number;
  localIceCandidates: number;
  remoteIceCandidates: number;
  signalingState: string;
  iceGatheringState: string;
  iceConnectionState: string;
  peerConnectionState: string;
  signalingErrors: number;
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
  const [statsDiagnostics, setStatsDiagnostics] = useState<string[]>([]);
  const [diagnosticState, setDiagnosticState] = useState<DiagnosticState>({
    realtime: "not connected",
    authenticatedIdentity: "not checked",
    activeCallAuthorization: "not checked",
    dmAuthorization: "not applicable",
    roomAuthorization: "not applicable",
    topic: "not created",
    presenceTrack: "not attempted",
    joinBroadcast: "not attempted",
    lastBroadcast: "not attempted",
    offersSent: 0,
    offersReceived: 0,
    offersApplied: 0,
    answersSent: 0,
    answersReceived: 0,
    answersApplied: 0,
    localIceCandidates: 0,
    remoteIceCandidates: 0,
    signalingState: "not created",
    iceGatheringState: "new",
    iceConnectionState: "new",
    peerConnectionState: "new",
    signalingErrors: 0,
  });
  const [admin, setAdmin] = useState(false);
  const localStream = useRef<MediaStream | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const peers = useRef(new Map<string, RTCPeerConnection>());
  const creatingPeers = useRef(new Map<string, Promise<RTCPeerConnection | null>>());
  const audioElements = useRef(new Map<string, HTMLAudioElement>());
  const statsTimers = useRef(new Map<string, number>());
  const iceRecoveryTimers = useRef(new Map<string, number>());
  const iceRecoveryAttempts = useRef(new Map<string, number>());
  const pendingCandidates = useRef(new Map<string, RTCIceCandidateInit[]>());
  const iceServers = useRef<RTCIceServer[]>(STUN_SERVERS);

  const logDiagnostic = useCallback((message: string) => {
    setDiagnostics((items) => [...items.slice(-79), `${new Date().toLocaleTimeString()} · ${message}`]);
  }, []);

  const updateDiagnosticState = useCallback((updates: Partial<DiagnosticState>) => {
    setDiagnosticState((current) => ({ ...current, ...updates }));
  }, []);

  const logSignalingError = useCallback((message: string) => {
    setDiagnosticState((current) => ({ ...current, signalingErrors: current.signalingErrors + 1 }));
    logDiagnostic(`Signaling error: ${message}`);
    setStatus(message);
  }, [logDiagnostic]);

  const sendSignal = useCallback(async (signal: Omit<CallSignal, "from" | "callId">) => {
    const label = signal.kind === "join" ? "join broadcast" : `${signal.kind} broadcast`;
    if (!user?.id || !callId) {
      updateDiagnosticState({ lastBroadcast: `${label}: not attempted (call identity unavailable)` });
      if (signal.kind === "join") updateDiagnosticState({ joinBroadcast: "not attempted (call identity unavailable)" });
      throw new Error("Call signaling is not ready.");
    }
    try {
      const { error } = await supabase.rpc("send_voice_call_signal_v1", {
        p_call_id: callId,
        p_signal: signal,
      });
      if (error) throw error;
    } catch (error: unknown) {
      const errorType = error instanceof Error && /^[A-Za-z]+Error$/.test(error.name) ? error.name : "unknown error";
      if (signal.kind === "join") updateDiagnosticState({ joinBroadcast: `${label}: RPC rejected (${errorType})` });
      updateDiagnosticState({ lastBroadcast: `${label}: RPC rejected (${errorType})` });
      logDiagnostic(`send_voice_call_signal_v1(${signal.kind}) rejected (${errorType})`);
      throw new Error("Call signal was rejected.");
    }
    const resultText = `${label}: sent via authenticated RPC`;
    updateDiagnosticState({ lastBroadcast: resultText, ...(signal.kind === "join" ? { joinBroadcast: resultText } : {}) });
    logDiagnostic(`send_voice_call_signal_v1(${signal.kind}) completed`);
  }, [callId, logDiagnostic, updateDiagnosticState, user?.id]);

  const closePeer = useCallback((peerId: string) => {
    const statsTimer = statsTimers.current.get(peerId);
    if (statsTimer !== undefined) window.clearInterval(statsTimer);
    statsTimers.current.delete(peerId);
    const recoveryTimer = iceRecoveryTimers.current.get(peerId);
    if (recoveryTimer !== undefined) window.clearTimeout(recoveryTimer);
    iceRecoveryTimers.current.delete(peerId);
    iceRecoveryAttempts.current.delete(peerId);
    const peer = peers.current.get(peerId);
    peers.current.delete(peerId);
    if (peer) {
      peer.onconnectionstatechange = null;
      peer.onicecandidate = null;
      peer.oniceconnectionstatechange = null;
      peer.onicegatheringstatechange = null;
      peer.onsignalingstatechange = null;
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
        if (!event.candidate) return;
        setDiagnosticState((current) => ({ ...current, localIceCandidates: current.localIceCandidates + 1 }));
        const candidateInfo = event.candidate.toJSON();
        const candidateType = / typ (host|srflx|prflx|relay)(?: |$)/.exec(candidateInfo.candidate || "")?.[1] || "unknown";
        logDiagnostic(`Local ICE candidate gathered (${candidateType}${candidateInfo.protocol ? `/${candidateInfo.protocol}` : ""})`);
        void sendSignal({ kind: "ice", to: peerId, candidate: candidateInfo })
          .catch(() => logSignalingError("Could not send an ICE candidate."));
      };
      peer.onsignalingstatechange = () => {
        updateDiagnosticState({ signalingState: peer.signalingState });
        logDiagnostic(`WebRTC signalingState: ${peer.signalingState}`);
      };
      peer.onicegatheringstatechange = () => {
        updateDiagnosticState({ iceGatheringState: peer.iceGatheringState });
        logDiagnostic(`ICE gathering state: ${peer.iceGatheringState}`);
      };
      peer.oniceconnectionstatechange = () => {
        updateDiagnosticState({ iceConnectionState: peer.iceConnectionState });
        logDiagnostic(`ICE connection state: ${peer.iceConnectionState}`);
        if (peer.iceConnectionState === "connected" || peer.iceConnectionState === "completed") {
          const recoveryTimer = iceRecoveryTimers.current.get(peerId);
          if (recoveryTimer !== undefined) window.clearTimeout(recoveryTimer);
          iceRecoveryTimers.current.delete(peerId);
          iceRecoveryAttempts.current.delete(peerId);
        }
        if (peer.iceConnectionState === "disconnected" && !iceRecoveryTimers.current.has(peerId)) {
          logDiagnostic("ICE disconnected; allowing a brief network recovery window");
          const recoveryTimer = window.setTimeout(() => {
            iceRecoveryTimers.current.delete(peerId);
            if (peers.current.get(peerId) !== peer || peer.iceConnectionState !== "disconnected") return;
            if ((iceRecoveryAttempts.current.get(peerId) || 0) >= 1) {
              logDiagnostic("ICE recovery attempt already used; waiting for connection failure");
              return;
            }
            iceRecoveryAttempts.current.set(peerId, 1);
            try {
              peer.restartIce();
              void peer.createOffer().then((offer) => peer.setLocalDescription(offer)).then(async () => {
                if (peers.current.get(peerId) === peer && peer.localDescription) {
                  await sendSignal({ kind: "offer", to: peerId, sdp: peer.localDescription });
                  logDiagnostic("ICE restart offer sent");
                }
              }).catch(() => logSignalingError("Could not restart the ICE connection."));
            } catch {
              logSignalingError("Could not restart the ICE connection.");
            }
          }, 5000);
          iceRecoveryTimers.current.set(peerId, recoveryTimer);
        }
        if (peer.iceConnectionState === "failed") {
          setStatus("ICE connection failed. Closing the failed peer connection.");
          closePeer(peerId);
          void sendSignal({ kind: "leave", to: peerId }).catch(() => undefined);
        }
        void peer.getStats().then((report) => {
          report.forEach((stat: any) => {
            if (stat.type === "candidate-pair" && (stat.selected || stat.nominated && stat.state === "succeeded")) {
              const local = report.get(stat.localCandidateId) as any;
              const remote = report.get(stat.remoteCandidateId) as any;
              logDiagnostic(`Route selected: ${local?.candidateType || "unknown"} → ${remote?.candidateType || "unknown"}`);
            }
          });
        }).catch(() => undefined);
      };
      localStream.current?.getTracks().forEach((track) => {
        peer.addTrack(track, localStream.current!);
        logDiagnostic(`Microphone track added (${track.readyState}, enabled: ${track.enabled})`);
      });
      peer.onconnectionstatechange = () => {
        updateDiagnosticState({ peerConnectionState: peer.connectionState });
        logDiagnostic(`Peer connection state: ${peer.connectionState}`);
        if (peer.connectionState === "connected") setStatus("Connected");
        if (peer.connectionState === "failed") {
          setStatus("Call connection failed. Check your network connection.");
          closePeer(peerId);
        }
        if (peer.connectionState === "closed") closePeer(peerId);
      };
      peer.ontrack = (event) => {
        logDiagnostic(`Remote ${event.track.kind} track received (${event.track.readyState})`);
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
          logDiagnostic("Remote audio playback started");
        }).catch(() => {
          if (peers.current.get(peerId) !== peer) return;
          setAudioPlaybackBlocked(true);
          setStatus("Call connected. Audio playback needs your permission.");
          logDiagnostic("Remote audio playback blocked");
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
              route = `${local?.candidateType || "unknown"}/${local?.protocol || "?"} → ${remote?.candidateType || "unknown"}/${remote?.protocol || "?"}`;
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
          setStatsDiagnostics(lines);
        }).catch(() => undefined);
      }, 1500);
      statsTimers.current.set(peerId, statsTimer);
      if (makeOffer) {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        if (peers.current.get(peerId) !== peer) return null;
        await sendSignal({ kind: "offer", to: peerId, sdp: peer.localDescription || undefined });
        setDiagnosticState((current) => ({ ...current, offersSent: current.offersSent + 1 }));
        logDiagnostic("Offer sent");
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
  }, [closePeer, logDiagnostic, logSignalingError, sendSignal, updateDiagnosticState]);

  const applyQueuedIce = useCallback(async (peerId: string, peer: RTCPeerConnection) => {
    const { applied, failed } = await flushRemoteCandidates(peer, pendingCandidates.current, peerId);
    if (applied || failed) {
      logDiagnostic(`Queued remote ICE candidates: ${applied} applied, ${failed} rejected`);
    }
  }, [logDiagnostic]);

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
      setDiagnosticState((current) => ({ ...current, offersApplied: current.offersApplied + 1 }));
      logDiagnostic("Offer applied as remote description");
      await applyQueuedIce(signal.from, peer);
      if (peers.current.get(signal.from) !== peer) return;
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      if (peers.current.get(signal.from) !== peer) return;
      await sendSignal({ kind: "answer", to: signal.from, sdp: peer.localDescription || undefined });
      setDiagnosticState((current) => ({ ...current, answersSent: current.answersSent + 1 }));
      logDiagnostic("Answer sent");
    } else if (signal.kind === "answer" && signal.sdp) {
      const peer = peers.current.get(signal.from);
      if (peer?.signalingState === "have-local-offer") {
        await peer.setRemoteDescription(signal.sdp);
        setDiagnosticState((current) => ({ ...current, answersApplied: current.answersApplied + 1 }));
        logDiagnostic("Answer applied as remote description");
        await applyQueuedIce(signal.from, peer);
      }
    } else if (signal.kind === "ice" && signal.candidate) {
      const peer = peers.current.get(signal.from);
      if (peer?.remoteDescription) await peer.addIceCandidate(signal.candidate);
      else pendingCandidates.current.set(signal.from, [...(pendingCandidates.current.get(signal.from) || []), signal.candidate]);
      logDiagnostic(peer?.remoteDescription ? "Remote ICE candidate applied" : "Remote ICE candidate queued pending remote description");
    } else if (signal.kind === "join" && user.id.localeCompare(signal.from) < 0) {
      await createPeer(signal.from, true);
    }
  }, [applyQueuedIce, callId, closePeer, createPeer, logDiagnostic, sendSignal, user?.id]);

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
        const meteredPresence = {
          username: response.headers.get("X-Metered-Turn-Username-Present") === "true",
          password: response.headers.get("X-Metered-Turn-Password-Present") === "true",
          urls: response.headers.get("X-Metered-Turn-Urls-Present") === "true",
        };
        if (!response.ok) {
          throw new Error(`TURN endpoint HTTP ${response.status} · Metered vars present: username ${meteredPresence.username}, password ${meteredPresence.password}, URLs ${meteredPresence.urls}`);
        }
        const configured = readTurnServers(await response.json());
        if (!mounted) return;
        if (configured.length) {
          iceServers.current = [...STUN_SERVERS, ...configured];
          setTurnWarning(null);
          logDiagnostic(`TURN endpoint HTTP ${response.status}; validated ${configured.length} relay server entry`);
        } else {
          setTurnWarning(`TURN not configured · Metered vars present: username ${meteredPresence.username}, password ${meteredPresence.password}, URLs ${meteredPresence.urls}`);
          logDiagnostic(`TURN endpoint HTTP ${response.status}; browser ICE validation accepted no relay servers`);
        }
      } catch (error: unknown) {
        if (mounted) setTurnWarning(error instanceof Error && error.name !== "AbortError"
          ? `${error.message}. Attempting STUN fallback.`
          : "TURN endpoint unavailable. Attempting STUN fallback.");
      } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
      }
    };

    const verifyAuthorization = async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      const authenticatedId = authData.user?.id;
      if (authError || !authenticatedId) {
        updateDiagnosticState({ authenticatedIdentity: `not verified${authError?.status ? ` (HTTP ${authError.status})` : ""}` });
        return;
      }
      updateDiagnosticState({
        authenticatedIdentity: authenticatedId === user.id
          ? `verified (${authenticatedId.slice(0, 8)})`
          : `mismatch (app ${user.id.slice(0, 8)}, session ${authenticatedId.slice(0, 8)})`,
      });

      const { data: call, error: callError } = await supabase.from("call_history")
        .select("status, caller_id, participants, channel_id, direct_message_conversation_id")
        .eq("id", callId).maybeSingle();
      if (callError || !call) {
        updateDiagnosticState({ activeCallAuthorization: `call row unavailable${callError?.code ? ` (${callError.code})` : ""}` });
      } else {
        const scopeMatches = scope === "dm"
          ? call.direct_message_conversation_id === id && !call.channel_id
          : call.channel_id === id && !call.direct_message_conversation_id;
        const { data: recipient, error: recipientError } = await supabase.from("call_recipients")
          .select("status").eq("call_id", callId).eq("user_id", authenticatedId).maybeSingle();
        const member = call.caller_id === authenticatedId
          || (call.participants || []).includes(authenticatedId)
          || Boolean(recipient && ["ringing", "answered"].includes(recipient.status));
        const eligible = call.status === "ongoing" && scopeMatches && member && !recipientError;
        updateDiagnosticState({
          activeCallAuthorization: `${eligible ? "eligible" : "denied"} (ongoing=${call.status === "ongoing"}, scope=${scopeMatches}, member=${member}${recipientError?.code ? `, recipient=${recipientError.code}` : ""})`,
        });
      }

      if (scope === "dm") {
        const { data, error } = await (supabase as any).rpc("can_send_dm", { conversation: id });
        updateDiagnosticState({ dmAuthorization: error ? `error (${error.code || "unknown"})` : String(data) });
      } else {
        const { data, error } = await (supabase as any).rpc("can_read_chat_room", { room: id });
        updateDiagnosticState({ roomAuthorization: error ? `error (${error.code || "unknown"})` : String(data) });
      }
    };

    const start = async () => {
      try {
        void verifyAuthorization().catch(() => {
          updateDiagnosticState({
            authenticatedIdentity: "verification request failed",
            activeCallAuthorization: "verification request failed",
            dmAuthorization: scope === "dm" ? "verification request failed" : "not applicable",
            roomAuthorization: scope === "room" ? "verification request failed" : "not applicable",
          });
          logDiagnostic("Authorization diagnostics request failed");
        });
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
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
        logDiagnostic(`Microphone granted; ${microphoneTracks.length} audio track(s), ${microphoneTracks[0].readyState}`);
        await loadIceServers();
        if (!mounted || localStream.current !== stream) return;
        setStatus("Waiting for other participants…");

        const topic = scope === "room" ? `voice-call:room:${id}` : `voice-call:dm:${id}`;
        updateDiagnosticState({ topic });
        logDiagnostic(`Subscribing to private topic ${topic}`);
        callChannel = supabase.channel(topic, { config: { private: true, presence: { key: user.id }, broadcast: { self: false, ack: true } } });
        channelRef.current = callChannel;
        callChannel.on("broadcast", { event: "call_signal" }, (message: { payload?: CallSignal }) => {
          const signal = message.payload;
          if (!mounted || !signal || typeof signal.from !== "string" || signal.from === user.id
            || signal.callId !== callId || (signal.to && signal.to !== user.id)) return;
          if (signal.kind === "offer") {
            setDiagnosticState((current) => ({ ...current, offersReceived: current.offersReceived + 1 }));
            logDiagnostic("Offer received");
          } else if (signal.kind === "answer") {
            setDiagnosticState((current) => ({ ...current, answersReceived: current.answersReceived + 1 }));
            logDiagnostic("Answer received");
          } else if (signal.kind === "ice" && signal.candidate) {
            setDiagnosticState((current) => ({ ...current, remoteIceCandidates: current.remoteIceCandidates + 1 }));
          }
          // Serialize SDP and trickle-ICE for each sender; separate peers remain independent.
          const previous = signalQueues.get(signal.from) || Promise.resolve();
          const next = previous.then(async () => {
            if (mounted && localStream.current) await handleSignal(signal);
          }).catch(() => {
                if (mounted) logSignalingError("Could not complete the audio connection negotiation.");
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
              void createPeer(peerId, true).catch(() => logSignalingError("Could not start the audio connection."));
            }
          }
        });
        callChannel.subscribe(async (channelStatus) => {
          if (!mounted || !localStream.current) return;
          updateDiagnosticState({ realtime: channelStatus });
          logDiagnostic(`Supabase Realtime: ${channelStatus}`);
          if (channelStatus !== "SUBSCRIBED") {
            if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") {
              logSignalingError("Could not connect to the secure call channel.");
            }
            return;
          }
          let tracked: string | undefined;
          try {
            tracked = await callChannel?.track({ user_id: user.id });
          } catch (error: unknown) {
            const errorType = error instanceof Error && /^[A-Za-z]+Error$/.test(error.name) ? error.name : "unknown error";
            updateDiagnosticState({ presenceTrack: `channel.track(): rejected (${errorType}; no return value)` });
            logDiagnostic(`channel.track() rejected (${errorType}) before returning a status`);
            if (mounted && localStream.current) logSignalingError("Presence tracking failed.");
            return;
          }
          const trackResult = tracked ?? "no return value";
          updateDiagnosticState({ presenceTrack: `channel.track(): ${trackResult}` });
          logDiagnostic(`channel.track() returned ${JSON.stringify(trackResult)}`);
          if (!mounted || tracked !== "ok") {
            if (mounted) logSignalingError(`Presence tracking failed (${trackResult}).`);
            return;
          }
          try {
            await sendSignal({ kind: "join" });
          } catch {
            logSignalingError("Join broadcast failed after Presence tracking.");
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
      iceRecoveryTimers.current.forEach((recoveryTimer) => window.clearTimeout(recoveryTimer));
      iceRecoveryTimers.current.clear();
      iceRecoveryAttempts.current.clear();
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
  }, [callId, closePeer, createPeer, handleSignal, id, launchMode, logDiagnostic, logSignalingError, scope, sendSignal, startedAt, updateDiagnosticState, user?.id]);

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
    try {
      if (sendLeave) await sendSignal({ kind: "leave" });
    } catch {
      // The database may already have ended the call and rejected the leave signal.
    } finally {
      localStream.current?.getTracks().forEach((track) => track.stop());
      localStream.current = null;
      [...peers.current.keys()].forEach(closePeer);
      creatingPeers.current.clear();
      pendingCandidates.current.clear();
      setStatus("Call ended");
      audioElements.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
      audioElements.current.clear();
    }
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
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">Connection diagnostics</summary>
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 break-words">
          <dt>Realtime</dt><dd>{diagnosticState.realtime}</dd>
          <dt>Auth identity</dt><dd>{diagnosticState.authenticatedIdentity}</dd>
          <dt>Active call authorization</dt><dd>{diagnosticState.activeCallAuthorization}</dd>
          <dt>DM authorization</dt><dd>{diagnosticState.dmAuthorization}</dd>
          <dt>Room authorization</dt><dd>{diagnosticState.roomAuthorization}</dd>
          <dt>Private topic</dt><dd>{diagnosticState.topic}</dd>
          <dt>Presence track</dt><dd>{diagnosticState.presenceTrack}</dd>
          <dt>Join broadcast</dt><dd>{diagnosticState.joinBroadcast}</dd>
          <dt>Last broadcast</dt><dd>{diagnosticState.lastBroadcast}</dd>
          <dt>Offer sent / received / applied</dt><dd>{diagnosticState.offersSent} / {diagnosticState.offersReceived} / {diagnosticState.offersApplied}</dd>
          <dt>Answer sent / received / applied</dt><dd>{diagnosticState.answersSent} / {diagnosticState.answersReceived} / {diagnosticState.answersApplied}</dd>
          <dt>Local / remote ICE candidates</dt><dd>{diagnosticState.localIceCandidates} / {diagnosticState.remoteIceCandidates}</dd>
          <dt>signalingState</dt><dd>{diagnosticState.signalingState}</dd>
          <dt>ICE gathering</dt><dd>{diagnosticState.iceGatheringState}</dd>
          <dt>ICE connection</dt><dd>{diagnosticState.iceConnectionState}</dd>
          <dt>Peer connection</dt><dd>{diagnosticState.peerConnectionState}</dd>
          <dt>Signaling errors</dt><dd>{diagnosticState.signalingErrors}</dd>
        </dl>
        {statsDiagnostics.length > 0 && <ul className="mt-2 space-y-0.5">{statsDiagnostics.map((entry) => <li key={entry}>{entry}</li>)}</ul>}
        {diagnostics.length > 0 && <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto border-t border-border pt-2">{diagnostics.slice(-40).map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}</ul>}
      </details>
    </section>
  );
}
