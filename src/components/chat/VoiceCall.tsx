import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Volume2, VolumeX } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { isChatAdmin } from "@/lib/chat";

type VoiceCallProps = {
  scope: "room" | "dm";
  id: string;
  launchMode?: "outgoing" | "incoming";
};

type Signal = {
  kind: "invite" | "accept" | "reject" | "join" | "leave" | "end" | "offer" | "answer" | "ice";
  from: string;
  to?: string;
  name?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export function VoiceCall({ scope, id, launchMode }: VoiceCallProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState<"idle" | "calling" | "incoming" | "active" | "rejected">("idle");
  const [incomingName, setIncomingName] = useState("");
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [peerIds, setPeerIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const launchedRef = useRef(false);
  const incomingCallerRef = useRef<string | null>(null);
  const channelRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef(new Map<string, RTCPeerConnection>());
  const audioRef = useRef(new Map<string, HTMLAudioElement>());
  const pendingIceRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const statusRef = useRef(status);
  const speakerOnRef = useRef(speakerOn);
  const userIdRef = useRef(user?.id);
  statusRef.current = status;
  speakerOnRef.current = speakerOn;
  userIdRef.current = user?.id;

  const topic = `voice-call:${scope}:${id}`;

  useEffect(() => {
    let active = true;
    setIsAdmin(false);
    if (user?.id) {
      void isChatAdmin().then((admin) => {
        if (active) setIsAdmin(admin);
      }).catch(() => {
        if (active) setIsAdmin(false);
      });
    }
    return () => { active = false; };
  }, [user?.id]);

  const sendSignal = useCallback(async (signal: Omit<Signal, "from">) => {
    const channel = channelRef.current;
    const from = userIdRef.current;
    if (!channel || !from) return;
    await channel.send({ type: "broadcast", event: "call_signal", payload: { ...signal, from } });
  }, []);

  const stopMedia = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    peersRef.current.forEach((peer) => peer.close());
    peersRef.current.clear();
    audioRef.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
    audioRef.current.clear();
    pendingIceRef.current.clear();
    setPeerIds([]);
    setMuted(false);
    setSpeakerOn(true);
  }, []);

  const connectPeer = useCallback(async (remoteId: string, offerer: boolean) => {
    if (!streamRef.current || !channelRef.current || remoteId === userIdRef.current) return;
    const existing = peersRef.current.get(remoteId);
    if (existing) return;
    const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peersRef.current.set(remoteId, peer);
    streamRef.current.getTracks().forEach((track) => peer.addTrack(track, streamRef.current!));
    peer.onicecandidate = (event) => {
      if (event.candidate) void sendSignal({ kind: "ice", to: remoteId, candidate: event.candidate.toJSON() });
    };
    peer.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      let audio = audioRef.current.get(remoteId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        audioRef.current.set(remoteId, audio);
      }
      if (audio.srcObject !== stream) {
        audio.srcObject = stream;
        audio.volume = speakerOnRef.current ? 1 : 0;
        void audio.play().catch(() => toast({ title: "Tap to hear the call", description: "Your browser blocked automatic audio playback." }));
      }
    };
    peer.onconnectionstatechange = () => {
      if (["failed", "closed"].includes(peer.connectionState)) {
        peer.close();
        peersRef.current.delete(remoteId);
        audioRef.current.get(remoteId)?.pause();
        audioRef.current.delete(remoteId);
        setPeerIds((items) => items.filter((item) => item !== remoteId));
      }
    };
    setPeerIds((items) => items.includes(remoteId) ? items : [...items, remoteId]);
    if (offerer) {
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await sendSignal({ kind: "offer", to: remoteId, sdp: peer.localDescription ?? undefined });
    }
    return peer;
  }, [sendSignal, toast]);

  const handleSignal = useCallback(async (incoming: Signal) => {
    const me = userIdRef.current;
    if (!me || incoming.from === me) return;
    if (incoming.kind === "invite") {
      if (statusRef.current === "active") {
        await sendSignal({ kind: "accept", to: incoming.from });
        await sendSignal({ kind: "join", to: incoming.from });
      } else if (statusRef.current === "idle" || statusRef.current === "rejected") {
        incomingCallerRef.current = incoming.from;
        setIncomingName(incoming.name || "A chat participant");
        setStatus("incoming");
        toast({ title: "Incoming voice call", description: `${incoming.name || "A chat participant"} is calling.` });
      }
      return;
    }
    if (incoming.kind === "accept") {
      if (statusRef.current === "calling") setStatus("active");
      if (me.localeCompare(incoming.from) < 0) await connectPeer(incoming.from, true);
      return;
    }
    if (incoming.kind === "reject" && incoming.to === me) {
      setStatus("rejected");
      return;
    }
    if (incoming.kind === "end") {
      await channelRef.current?.untrack();
      stopMedia();
      setStatus("idle");
      return;
    }
    if (incoming.kind === "leave") {
      peersRef.current.get(incoming.from)?.close();
      peersRef.current.delete(incoming.from);
      audioRef.current.get(incoming.from)?.pause();
      audioRef.current.delete(incoming.from);
      setPeerIds((items) => items.filter((item) => item !== incoming.from));
      return;
    }
    if (incoming.kind === "join" && streamRef.current) {
      if (me.localeCompare(incoming.from) < 0) await connectPeer(incoming.from, true);
      return;
    }
    if (incoming.kind === "offer" && incoming.to === me && incoming.sdp) {
      const peer = await connectPeer(incoming.from, false);
      if (!peer) return;
      await peer.setRemoteDescription(incoming.sdp);
      for (const candidate of pendingIceRef.current.get(incoming.from) || []) await peer.addIceCandidate(candidate);
      pendingIceRef.current.delete(incoming.from);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await sendSignal({ kind: "answer", to: incoming.from, sdp: peer.localDescription ?? undefined });
      return;
    }
    if (incoming.kind === "answer" && incoming.to === me && incoming.sdp) {
      const peer = peersRef.current.get(incoming.from);
      if (peer) await peer.setRemoteDescription(incoming.sdp);
      return;
    }
    if (incoming.kind === "ice" && incoming.to === me && incoming.candidate) {
      const peer = peersRef.current.get(incoming.from);
      if (peer?.remoteDescription) await peer.addIceCandidate(incoming.candidate);
      else pendingIceRef.current.set(incoming.from, [...(pendingIceRef.current.get(incoming.from) || []), incoming.candidate]);
    }
  }, [connectPeer, sendSignal, stopMedia, toast]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel(topic, {
      config: { private: true, presence: { key: user.id }, broadcast: { self: false } },
    });
    channel.on("presence", { event: "sync" }, () => {
      const me = userIdRef.current;
      if (!me || !streamRef.current) return;
      for (const participantId of Object.keys(channel.presenceState())) {
        if (me.localeCompare(participantId) < 0) void connectPeer(participantId, true);
      }
    });
    channel.on("broadcast", { event: "call_signal" }, (message: { payload?: Signal }) => {
      void handleSignal(message.payload ?? message as unknown as Signal);
    });
    channel.subscribe((channelStatus: string) => {
      setReady(channelStatus === "SUBSCRIBED");
      if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") {
        toast({ title: "Calls unavailable", description: "Could not join the secure call channel. Check chat membership and Realtime policies.", variant: "destructive" });
      }
    });
    channelRef.current = channel;
    return () => {
      stopMedia();
      setReady(false);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [connectPeer, handleSignal, stopMedia, topic, toast, user?.id]);

  const acquireMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone calling requires HTTPS and a supported browser.");
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (error) {
      const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "PermissionDeniedError");
      throw new Error(denied ? "Allow microphone access to join the voice call." : "Could not access your microphone.");
    }
  };

  const startCall = async () => {
    if (!ready || !isAdmin) return;
    try {
      await acquireMic();
      setStatus("calling");
      await sendSignal({ kind: "invite", name: profile?.username || "A chat participant" });
      await channelRef.current?.track({ user_id: user?.id, joined_at: new Date().toISOString() });
    } catch (error) {
      toast({ title: "Could not start call", description: error instanceof Error ? error.message : "Microphone access failed.", variant: "destructive" });
    }
  };

  const acceptCall = async () => {
    if (!ready) return;
    try {
      await acquireMic();
      setStatus("active");
      await sendSignal({ kind: "accept" });
      await sendSignal({ kind: "join" });
      await channelRef.current?.track({ user_id: user?.id, joined_at: new Date().toISOString() });
      const otherUsers = Object.keys(channelRef.current?.presenceState() ?? {}).filter((id) => id !== user?.id);
      for (const otherId of otherUsers) {
        if (user?.id && user.id.localeCompare(otherId) < 0) await connectPeer(otherId, true);
      }
    } catch (error) {
      toast({ title: "Could not join call", description: error instanceof Error ? error.message : "Microphone access failed.", variant: "destructive" });
    }
  };

  const rejectCall = async () => {
    if (incomingCallerRef.current) await sendSignal({ kind: "reject", to: incomingCallerRef.current });
    incomingCallerRef.current = null;
    setStatus("idle");
  };

  const leaveCall = async () => {
    if (status === "calling") await sendSignal({ kind: "end" });
    else await sendSignal({ kind: "leave" });
    await channelRef.current?.untrack();
    stopMedia();
    setStatus("idle");
  };

  const endCall = async () => {
    await sendSignal({ kind: "end" });
    await channelRef.current?.untrack();
    stopMedia();
    setStatus("idle");
  };

  useEffect(() => {
    if (!ready || !launchMode || launchedRef.current || (launchMode === "outgoing" && !isAdmin)) return;
    launchedRef.current = true;
    if (launchMode === "outgoing") void startCall();
    else void acceptCall();
  }, [ready, launchMode, isAdmin]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    audioRef.current.forEach((audio) => { audio.volume = next ? 1 : 0; });
  };

  if (!user) return null;
  return (
    <section className="rounded-xl border bg-card p-3" aria-label="Voice call">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{status === "active" ? `Call connected · ${peerIds.length + 1} participant${peerIds.length === 0 ? "" : "s"}` : status === "calling" ? "Calling chat participants…" : status === "incoming" ? `Incoming call from ${incomingName}` : status === "rejected" ? "Call declined" : "Voice call"}</p>
          <p className="text-xs text-muted-foreground">{status === "incoming" ? "Accept to join, or decline the invitation." : "Private to members of this chat."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(status === "idle" || status === "rejected") && isAdmin && <Button size="sm" disabled={!ready} onClick={() => void startCall()}><Phone className="mr-1 size-4" /> Start call</Button>}
          {status === "incoming" && <><Button size="sm" onClick={() => void acceptCall()}><Phone className="mr-1 size-4" /> Accept</Button><Button size="sm" variant="outline" onClick={() => void rejectCall()}><PhoneOff className="mr-1 size-4" /> Decline</Button></>}
          {(status === "calling" || status === "active") && <><Button size="sm" variant="outline" onClick={toggleMute} aria-label={muted ? "Unmute microphone" : "Mute microphone"}>{muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</Button><Button size="sm" variant="outline" onClick={toggleSpeaker} aria-label={speakerOn ? "Mute speaker" : "Enable speaker"}>{speakerOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</Button><Button size="sm" variant="outline" onClick={() => void leaveCall()}><PhoneOff className="mr-1 size-4" /> {status === "calling" ? "Cancel" : "Leave"}</Button>{scope === "room" && status === "active" && isAdmin && <Button size="sm" variant="destructive" onClick={() => void endCall()}><PhoneOff className="mr-1 size-4" /> End for everyone</Button>}</>}
        </div>
      </div>
    </section>
  );
}
