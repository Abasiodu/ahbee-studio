"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { isChatAdmin } from "@/lib/chat";
import { useAuth } from "@/hooks/useAuth";

type VoiceCallProps = {
  scope: "room" | "dm";
  id: string;
  callId?: string;
  channelName?: string | null;
  callTitle?: string;
  startedAt?: string;
  launchMode?: "outgoing" | "incoming";
};

type Signal = {
  callId: string;
  kind: "offer" | "answer" | "ice" | "leave" | "end";
  from: string;
  to?: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

type Participant = { userId: string; name: string };
const STUN_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function VoiceCall({ scope, id, callId, channelName, callTitle, startedAt, launchMode }: VoiceCallProps) {
  const { user, profile } = useAuth();
  const localStreamRef = useRef<MediaStream | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>(STUN_SERVERS);
  const peersRef = useRef(new Map<string, RTCPeerConnection>());
  const pendingIceRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const remoteAudioRefs = useRef(new Map<string, HTMLAudioElement>());
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [muted, setMuted] = useState(false);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [audioNeedsGesture, setAudioNeedsGesture] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState("Requesting microphone…");
  const [turnWarning, setTurnWarning] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [left, setLeft] = useState(false);
  const userId = user?.id;
  const displayName = profile?.full_name || profile?.username || "You";

  const sendSignal = useCallback(async (signal: Omit<Signal, "callId" | "from">) => {
    if (!userId || !callId || !channelRef.current) return;
    const result = await channelRef.current.send({
      type: "broadcast",
      event: "signal",
      payload: { ...signal, callId, from: userId } satisfies Signal,
    });
    if (result !== "ok") setStatus("Signaling connection interrupted");
  }, [callId, userId]);

  const closePeer = useCallback((remoteId: string) => {
    const peer = peersRef.current.get(remoteId);
    if (peer) {
      peer.onicecandidate = null;
      peer.ontrack = null;
      peer.close();
      peersRef.current.delete(remoteId);
    }
    pendingIceRef.current.delete(remoteId);
    setRemoteStreams((current) => {
      const next = { ...current };
      delete next[remoteId];
      return next;
    });
  }, []);

  const createPeer = useCallback((remoteId: string) => {
    const existing = peersRef.current.get(remoteId);
    if (existing && existing.signalingState !== "closed") return existing;
    const peer = new RTCPeerConnection({ iceServers: iceServersRef.current });
    peersRef.current.set(remoteId, peer);
    localStreamRef.current?.getTracks().forEach((track) => peer.addTrack(track, localStreamRef.current!));
    peer.onicecandidate = (event) => {
      if (event.candidate) void sendSignal({ kind: "ice", to: remoteId, candidate: event.candidate.toJSON() });
    };
    peer.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      setRemoteStreams((current) => ({ ...current, [remoteId]: stream }));
    };
    peer.onconnectionstatechange = () => {
      const all = [...peersRef.current.values()];
      if (all.some((connection) => connection.connectionState === "connected")) setStatus("Connected");
      else if (all.some((connection) => connection.connectionState === "failed")) setStatus("Reconnecting…");
      else if (all.some((connection) => connection.connectionState === "disconnected")) setStatus("Connection interrupted · reconnecting…");
      else setStatus("Waiting for participants…");
      if (peer.connectionState === "failed" && userId && userId.localeCompare(remoteId) < 0) {
        void peer.createOffer({ iceRestart: true }).then((offer) => peer.setLocalDescription(offer).then(() => sendSignal({ kind: "offer", to: remoteId, description: offer }))).catch(() => setStatus("Could not reconnect to a participant"));
      }
    };
    return peer;
  }, [sendSignal, userId]);

  const offerPeer = useCallback(async (remoteId: string) => {
    if (!userId || userId.localeCompare(remoteId) >= 0) return;
    const peer = createPeer(remoteId);
    if (peer.signalingState !== "stable") return;
    try {
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await sendSignal({ kind: "offer", to: remoteId, description: offer });
    } catch {
      setStatus("Could not connect to a participant");
    }
  }, [createPeer, sendSignal, userId]);

  const processSignal = useCallback(async (signal: Signal) => {
    if (!userId || signal.callId !== callId || signal.from === userId || (signal.to && signal.to !== userId)) return;
    if (signal.kind === "end") {
      setLeft(true);
      return;
    }
    if (signal.kind === "leave") {
      closePeer(signal.from);
      setParticipants((current) => current.filter((participant) => participant.userId !== signal.from));
      return;
    }
    const peer = createPeer(signal.from);
    try {
      if (signal.kind === "offer" && signal.description) {
        await peer.setRemoteDescription(signal.description);
        const queued = pendingIceRef.current.get(signal.from) || [];
        for (const candidate of queued) await peer.addIceCandidate(candidate);
        pendingIceRef.current.delete(signal.from);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        await sendSignal({ kind: "answer", to: signal.from, description: answer });
      } else if (signal.kind === "answer" && signal.description) {
        await peer.setRemoteDescription(signal.description);
        const queued = pendingIceRef.current.get(signal.from) || [];
        for (const candidate of queued) await peer.addIceCandidate(candidate);
        pendingIceRef.current.delete(signal.from);
      } else if (signal.kind === "ice" && signal.candidate) {
        if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
        else pendingIceRef.current.set(signal.from, [...(pendingIceRef.current.get(signal.from) || []), signal.candidate]);
      }
    } catch {
      setStatus("Could not establish a connection; retrying…");
    }
  }, [callId, closePeer, createPeer, sendSignal, userId]);

  useEffect(() => {
    if (!userId || !callId) return;
    let cancelled = false;
    let callChannel: ReturnType<typeof supabase.channel> | null = null;
    let stateChannel: ReturnType<typeof supabase.channel> | null = null;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
        setStatus("This browser does not support voice calls");
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setStatus("Sign in again to join this call");
        return;
      }
      let iceServers = STUN_SERVERS;
      try {
        const response = await fetch(`/api/voice/turn?callId=${encodeURIComponent(callId)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (response.status === 403 || response.status === 404) {
          setStatus("This call has ended or you are not authorized to join");
          return;
        }
        if (response.ok) {
          const config = await response.json() as { iceServers?: RTCIceServer[]; turnConfigured?: boolean };
          if (config.turnConfigured && config.iceServers?.length) iceServers = [...STUN_SERVERS, ...config.iceServers];
          else setTurnWarning(true);
        } else {
          setTurnWarning(true);
        }
      } catch {
        setTurnWarning(true);
      }
      iceServersRef.current = iceServers;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;
        stream.getAudioTracks().forEach((track) => { track.enabled = !muted; });
        setStatus("Connecting to call…");
      } catch {
        setStatus("Microphone permission is required to join");
        return;
      }

      callChannel = supabase.channel(`voice-call:${scope}:${id}`, {
        config: { private: true, broadcast: { self: false }, presence: { key: userId } },
      });
      channelRef.current = callChannel;
      callChannel
        .on("broadcast", { event: "signal" }, ({ payload }) => { void processSignal(payload as Signal); })
        .on("presence", { event: "sync" }, () => {
          if (!callChannel) return;
          const state = callChannel.presenceState<Record<string, unknown>>();
          const seen = new Map<string, Participant>();
          Object.values(state).flat().forEach((presence: any) => {
            const personId = String(presence.user_id || "");
            if (personId && personId !== userId && presence.call_id === callId) {
              seen.set(personId, { userId: personId, name: String(presence.name || "Channel member") });
              void offerPeer(personId);
            }
          });
          setParticipants([...seen.values()]);
          for (const peerId of peersRef.current.keys()) if (!seen.has(peerId)) closePeer(peerId);
        })
        .subscribe(async (subscriptionStatus) => {
          if (subscriptionStatus !== "SUBSCRIBED" || cancelled) return;
          const presenceStatus = await callChannel!.track({ user_id: userId, name: displayName, call_id: callId, joined_at: new Date().toISOString() });
          if (presenceStatus !== "ok") setStatus("Could not join call signaling");
          else setStatus("Waiting for participants…");
        });

      stateChannel = supabase.channel(`voice-call-state:${callId}`);
      stateChannel.on("postgres_changes", { event: "*", schema: "public", table: "call_history", filter: `id=eq.${callId}` }, (payload: any) => {
        if (payload.eventType === "DELETE" || payload.new?.status !== "ongoing") setLeft(true);
      }).subscribe();
    };

    void start();
    return () => {
      cancelled = true;
      void callChannel?.untrack();
      if (callChannel) void supabase.removeChannel(callChannel);
      if (stateChannel) void supabase.removeChannel(stateChannel);
      peersRef.current.forEach((peer) => peer.close());
      peersRef.current.clear();
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      channelRef.current = null;
      remoteAudioRefs.current.clear();
      pendingIceRef.current.clear();
    };
  }, [callId, closePeer, displayName, id, offerPeer, processSignal, scope, userId]);

  useEffect(() => {
    void isChatAdmin().then(setAdmin).catch(() => setAdmin(false));
  }, []);

  useEffect(() => {
    const base = startedAt ? new Date(startedAt).getTime() : Date.now();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - base) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    remoteAudioRefs.current.forEach((audio) => { audio.muted = !speakerEnabled; });
  }, [remoteStreams, speakerEnabled]);

  useEffect(() => {
    if (!left) return;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    peersRef.current.forEach((peer) => peer.close());
    peersRef.current.clear();
    void channelRef.current?.untrack();
    setRemoteStreams({});
  }, [left]);

  const leaveCall = async () => {
    if (scope === "dm" && callId) {
      const { error } = await supabase.rpc("end_dm_voice_call", { p_call_id: callId });
      if (error) setStatus("Could not end the call");
      else setLeft(true);
      return;
    }
    if (admin && callId) {
      try { await sendSignal({ kind: "end" }); } catch { setStatus("Ending call…"); }
      const { error } = await supabase.from("call_history").update({ status: "ended", ended_at: new Date().toISOString(), duration_seconds: elapsed }).eq("id", callId).eq("status", "ongoing");
      if (error) setStatus("Could not end the call for everyone");
      if (!error) setLeft(true);
    } else {
      if (userId) await sendSignal({ kind: "leave" });
      setLeft(true);
    }
  };

  const enableRemoteAudio = async () => {
    setSpeakerEnabled(true);
    const results = await Promise.all([...remoteAudioRefs.current.values()].map((audio) => audio.play().then(() => true).catch(() => false)));
    setAudioNeedsGesture(results.some((result) => !result));
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !nextMuted; });
    setMuted(nextMuted);
  };

  const time = `${Math.floor(elapsed / 60).toString().padStart(2, "0")}:${(elapsed % 60).toString().padStart(2, "0")}`;
  const participantCount = participants.length + (left ? 0 : 1);
  const shownStatus = left ? "Call ended" : status;
  const participantNames = useMemo(() => [{ userId: userId || "self", name: displayName }, ...participants], [displayName, participants, userId]);

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-left" aria-label="Voice call">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{channelName ? `#${channelName}` : callTitle || "Voice call"}</p>
          <p className="text-sm text-muted-foreground">{shownStatus} · {time}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-orange-800">{participantCount} {participantCount === 1 ? "participant" : "participants"}</span>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Call participants">
        {participantNames.map((person) => <li key={person.userId} className="rounded-full border border-orange-200 bg-white px-3 py-1 text-xs">{person.userId === userId ? `${person.name} (you)` : person.name}</li>)}
      </ul>
      {Object.entries(remoteStreams).map(([remoteId, stream]) => (
        <audio key={remoteId} autoPlay playsInline ref={(element) => {
          if (!element) { remoteAudioRefs.current.delete(remoteId); return; }
          remoteAudioRefs.current.set(remoteId, element);
          if (element.srcObject !== stream) element.srcObject = stream;
          element.muted = !speakerEnabled;
          void element.play().then(() => setAudioNeedsGesture(false)).catch(() => setAudioNeedsGesture(true));
        }} />
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={muted ? "destructive" : "outline"} disabled={left || !localStreamRef.current} onClick={toggleMute}>
          {muted ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}{muted ? "Unmute" : "Mute"}
        </Button>
        <Button size="sm" variant="outline" disabled={!Object.keys(remoteStreams).length} onClick={() => audioNeedsGesture ? void enableRemoteAudio() : setSpeakerEnabled((enabled) => !enabled)}>
          {speakerEnabled ? <Volume2 className="mr-2 h-4 w-4" /> : <VolumeX className="mr-2 h-4 w-4" />}{audioNeedsGesture ? "Tap to enable audio" : speakerEnabled ? "Speaker on" : "Speaker off"}
        </Button>
        <Button size="sm" variant="destructive" disabled={left} onClick={() => void leaveCall()}>
          <PhoneOff className="mr-2 h-4 w-4" />{scope === "dm" ? "End call" : admin ? "End for everyone" : "Leave call"}
        </Button>
      </div>
      {turnWarning && <p className="text-xs text-amber-800">No TURN relay is configured. Some networks may block direct audio; configure NITRO_TURN_URLS and NITRO_TURN_SHARED_SECRET on the server for reliable connectivity.</p>}
      {status === "Reconnecting…" || status.startsWith("Connection interrupted") ? <p role="status" className="text-xs text-orange-800">WebRTC is attempting to restore the connection. Check your network and microphone permissions if this continues.</p> : null}
    </section>
  );
}
