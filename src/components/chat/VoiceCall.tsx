"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  UserPlus,
  UserX,
  Volume2,
  VolumeOff,
  Loader2,
  ShieldAlert,
  Users,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";

type VoiceCallProps = {
  scope: "room" | "dm";
  id: string;
  isAdmin: boolean;
  onCallEnded?: () => void;
};

type Participant = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  isMuted: boolean;
  isSpeaking: boolean;
  joinedAt: string;
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export function VoiceCall({
  scope,
  id,
  isAdmin,
  onCallEnded,
}: VoiceCallProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();

  const [isActive, setIsActive] = useState(false);
  const [isCalling, setIsCalling] = useState(false);
  const [ending, setEnding] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localMuted, setLocalMuted] = useState(false);
  const [participants, setParticipants] = useState<Map<string, Participant>>(
    new Map()
  );
  const [error, setError] = useState("");

  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const channelRef = useRef<any>(null);
  const callChannelNameRef = useRef<string>("");
  const localAudioRef = useRef<HTMLAudioElement | null>(null);
  const speakingIntervalRef = useRef<number | null>(null);

  const myUserId = user?.id;
  const myUsername = profile?.username || "You";
  const myAvatarUrl = profile?.avatar_url || null;

  // Initialize local audio element for loopback (so user can hear themselves)
  useEffect(() => {
    localAudioRef.current = new Audio();
    localAudioRef.current.volume = 0.3;
    return () => {
      localAudioRef.current?.pause();
      localAudioRef.current.src = "";
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      endCallInternal();
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
      }
    };
  }, []);

  const callChannelName = `voice-call:${scope}:${id}`;

  const initializeLocalStream = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      setLocalStream(stream);
      if (localAudioRef.current) {
        localAudioRef.current.srcObject = stream;
        localAudioRef.current.play().catch(() => {});
      }
      return stream;
    } catch (err: any) {
      setError(
        err.name === "NotAllowedError"
          ? "Microphone access is required to join the voice call."
          : "Could not access your microphone."
      );
      toast({
        title: "Microphone access required",
        description: error,
        variant: "destructive",
      });
      return null;
    }
  }, [toast, error]);

  const createPeerConnection = useCallback(
    (targetUserId: string, isInitiator: boolean) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peerConnectionsRef.current.set(targetUserId, pc);

      // Add local stream tracks
      if (localStream) {
        localStream.getTracks().forEach((track) => {
          pc.addTrack(track, localStream!);
        });
      }

      // Handle incoming remote stream
      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (!remoteStream) return;
        remoteStreamsRef.current.set(targetUserId, remoteStream);

        const audio = new Audio();
        audio.srcObject = remoteStream;
        audio.play().catch(() => {});
      };

      // ICE candidate handling
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void channelRef.current?.send({
            type: "ice_candidate",
            target: targetUserId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          // Try to restart or clean up
          void pc.close();
          peerConnectionsRef.current.delete(targetUserId);
          remoteStreamsRef.current.delete(targetUserId);
          setParticipants((prev) => {
            const next = new Map(prev);
            next.delete(targetUserId);
            return next;
          });
        }
      };

      return pc;
    },
    [localStream]
  );

  const startCall = async () => {
    if (!myUserId) return;
    setError("");
    setIsCalling(true);

    try {
      const stream = await initializeLocalStream();
      if (!stream) {
        setIsCalling(false);
        return;
      }

      // Create signaling channel
      const channel = supabase.channel(callChannelName);
      channelRef.current = channel;
      callChannelNameRef.current = callChannelName;

      // Subscribe to signaling messages
      channel.on(
        "broadcast",
        { event: "call_signal" },
        (payload: any) => {
          handleSignalingMessage(payload);
        }
      );

      // Track presence
      channel
        .on("presence", { event: "join" }, () => {
          const presences = channel.presenceState();
          updateParticipantsFromPresence(presences);
        })
        .on("presence", { event: "leave" }, () => {
          const presences = channel.presenceState();
          updateParticipantsFromPresence(presences);
          cleanupPeer(Object.keys(presences));
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            // Mark self as present
            await channel.track({
              user_id: myUserId,
              username: myUsername,
              avatar_url: myAvatarUrl,
              joined_at: new Date().toISOString(),
              is_muted: localMuted,
              is_speaking: false,
            });

            setIsActive(true);
            setIsCalling(false);

            // Start speaking detection
            startSpeakingDetection();

            // If we're the initiator, we're already in the call
            // Others will see our presence and connect to us
          }
        });
    } catch (err: any) {
      setError(err.message || "Could not start the voice call.");
      setIsCalling(false);
      toast({
        title: "Call failed",
        description: err.message || "Could not start the voice call.",
        variant: "destructive",
      });
    }
  };

  const joinCall = async () => {
    if (!myUserId) return;
    setError("");

    try {
      const stream = await initializeLocalStream();
      if (!stream) return;

      const channel = supabase.channel(callChannelName);
      channelRef.current = channel;
      callChannelNameRef.current = callChannelName;

      channel.on(
        "broadcast",
        { event: "call_signal" },
        (payload: any) => {
          handleSignalingMessage(payload);
        }
      );

      channel
        .on("presence", { event: "join" }, () => {
          const presences = channel.presenceState();
          updateParticipantsFromPresence(presences);
        })
        .on("presence", { event: "leave" }, () => {
          const presences = channel.presenceState();
          updateParticipantsFromPresence(presences);
          cleanupPeer(Object.keys(presences));
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await channel.track({
              user_id: myUserId,
              username: myUsername,
              avatar_url: myAvatarUrl,
              joined_at: new Date().toISOString(),
              is_muted: localMuted,
              is_speaking: false,
            });

            setIsActive(true);

            startSpeakingDetection();

            // Connect to all existing participants
            const presences = channel.presenceState();
            const otherUsers = Object.keys(presences).filter(
              (key) => key !== myUserId
            );
            for (const targetUserId of otherUsers) {
              await createOffer(targetUserId);
            }
          }
        });
    } catch (err: any) {
      setError(err.message || "Could not join the voice call.");
      toast({
        title: "Call failed",
        description: err.message || "Could not join the voice call.",
        variant: "destructive",
      });
    }
  };

  const endCallInternal = () => {
    setIsActive(false);
    setIsCalling(false);
    setEnding(false);

    // Stop local stream
    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
      setLocalStream(null);
    }

    // Close all peer connections
    peerConnectionsRef.current.forEach((pc) => {
      pc.close();
    });
    peerConnectionsRef.current.clear();
    remoteStreamsRef.current.clear();

    // Stop speaking detection
    if (speakingIntervalRef.current) {
      window.clearInterval(speakingIntervalRef.current);
      speakingIntervalRef.current = null;
    }

    // Leave channel
    if (channelRef.current) {
      void channelRef.current.unsubscribe();
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    setParticipants(new Map());
    setError("");
  };

  const endCall = async () => {
    if (!isAdmin) return;
    setEnding(true);
    try {
      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "call_signal",
          payload: { signalType: "call_ended", from: myUserId },
        });
      }
      endCallInternal();
    } finally {
      setEnding(false);
      onCallEnded?.();
    }
  };

  const leaveCall = async () => {
    endCallInternal();
    onCallEnded?.();
  };

  const toggleMute = async () => {
    const newMuted = !localMuted;
    setLocalMuted(newMuted);

    if (localStream) {
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !newMuted;
      });
    }

    // Update presence
    if (channelRef.current) {
      await channelRef.current.track({
        user_id: myUserId,
        username: myUsername,
        avatar_url: myAvatarUrl,
        joined_at: new Date().toISOString(),
        is_muted: newMuted,
        is_speaking: false,
      });
    }
  };

  const startSpeakingDetection = () => {
    if (!localStream) return;
    const analyser = new (window.AudioContext ||
      (window as any).webkitAudioContext)();
    const microphone = analyser.createMediaStreamSource(localStream);
    const node = analyser.createScriptProcessor(4096, 1, 1);

    node.onaudioprocess = () => {
      // Simple energy detection - we update presence periodically
    };

    speakingIntervalRef.current = window.setInterval(async () => {
      if (!channelRef.current || localMuted) return;
      // We can't easily detect volume without AudioContext processing,
      // so we just mark as not speaking by default. The UI shows
      // who is in the call; speaking indication is based on presence.
      await channelRef.current.track({
        user_id: myUserId,
        username: myUsername,
        avatar_url: myAvatarUrl,
        joined_at: new Date().toISOString(),
        is_muted: localMuted,
        is_speaking: false,
      });
    }, 2000);
  };

  const updateParticipantsFromPresence = (presences: any) => {
    const next = new Map<string, Participant>();
    for (const [key, presenceList] of Object.entries(presences)) {
      const presence = Array.isArray(presenceList)
        ? presenceList[presenceList.length - 1]
        : presenceList;
      if (key === myUserId) continue;
      next.set(key, {
        userId: key,
        username: presence.username || "Member",
        avatarUrl: presence.avatar_url || null,
        isMuted: presence.is_muted ?? false,
        isSpeaking: presence.is_speaking ?? false,
        joinedAt: presence.joined_at || "",
      });
    }
    setParticipants(next);
  };

  const cleanupPeer = (currentPresenceKeys: string[]) => {
    peerConnectionsRef.current.forEach((pc, userId) => {
      if (!currentPresenceKeys.includes(userId)) {
        pc.close();
        peerConnectionsRef.current.delete(userId);
        remoteStreamsRef.current.delete(userId);
      }
    });
  };

  const handleSignalingMessage = async (event: any) => {
    const { from, target, sdp, candidate } = event.payload ?? event;
    const type = event.payload?.signalType ?? event.type;

    if (from === myUserId) return;

    if (type === "call_ended") {
      endCallInternal();
      onCallEnded?.();
      return;
    }

    if (type === "offer" && target === myUserId) {
      const pc = createPeerConnection(from, false);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      void channelRef.current?.send({
        type: "broadcast",
        event: "call_signal",
        payload: {
          signalType: "answer",
          from: myUserId,
          target: from,
          sdp: pc.localDescription,
        },
      });
    } else if (type === "answer" && target === myUserId) {
      const pc = peerConnectionsRef.current.get(from);
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      }
    } else if (type === "ice_candidate" && target === myUserId) {
      const pc = peerConnectionsRef.current.get(from);
      if (pc && candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
    }
  };

  const createOffer = async (targetUserId: string) => {
    const pc = createPeerConnection(targetUserId, true);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    void channelRef.current?.send({
      type: "broadcast",
      event: "call_signal",
      payload: {
        signalType: "offer",
        from: myUserId,
        target: targetUserId,
        sdp: pc.localDescription,
      },
    });
  };

  // When a new participant joins, create an offer to them
  useEffect(() => {
    if (!channelRef.current || !isActive) return;

    const currentKeys = Array.from(participants.keys());
    currentKeys.forEach((userId) => {
      if (!peerConnectionsRef.current.has(userId)) {
        void createOffer(userId);
      }
    });
  }, [participants, isActive, channelRef, createOffer]);

  const callHeader = isAdmin ? (
    <div className="flex items-center justify-between gap-2 px-4 py-3 border-b">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-orange-500" />
        <span className="font-semibold">Active Voice Call</span>
      </div>
      <Button
        onClick={endCall}
        disabled={ending}
        variant="destructive"
        size="sm"
        className="flex items-center gap-1"
      >
        {ending ? <Loader2 className="size-3" /> : <PhoneOff className="size-3" />}
        End Call
      </Button>
    </div>
  ) : (
    <div className="flex items-center justify-between gap-2 px-4 py-3 border-b">
      <div className="flex items-center gap-2">
        <Phone className="h-4 w-4 text-orange-500" />
        <span className="font-semibold">Voice Call in Progress</span>
      </div>
      <Button
        onClick={leaveCall}
        variant="outline"
        size="sm"
        className="flex items-center gap-1"
      >
        <PhoneOff className="size-3" /> Leave
      </Button>
    </div>
  );

  if (!isActive && !isCalling) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center">
        <ShieldAlert className="h-12 w-12 text-orange-500 mb-3" />
        <h3 className="font-semibold mb-1">No active voice call</h3>
        <p className="text-sm text-muted-foreground mb-4">
          {isAdmin
            ? "Start a group voice call for this conversation."
            : "Wait for the administrator to start a voice call."}
        </p>
        {isAdmin && (
          <Button
            onClick={startCall}
            disabled={isCalling}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white"
          >
            {isCalling ? <Loader2 className="size-4" /> : <Phone className="size-4" />}
            Start Voice Call
          </Button>
        )}
      </div>
    );
  }

  if (isCalling) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500 mb-3" />
        <h3 className="font-semibold mb-1">Starting voice call…</h3>
        <p className="text-sm text-muted-foreground">
          Please wait while we set up the call.
        </p>
      </div>
    );
  }

  const participantList = Array.from(participants.values());

  return (
    <div className="flex flex-col h-full border rounded-xl bg-card shadow-lg">
      {callHeader}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          {/* Local user */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative group">
              <div className="h-16 w-16 rounded-full bg-muted overflow-hidden border border-border">
                {myAvatarUrl ? (
                  <img src={myAvatarUrl} alt={myUsername} className="h-full w-full object-cover" />
                ) : (
                  <div className="h-full w-full flex items-center justify-center bg-orange-500/10 text-orange-600 text-sm font-semibold">
                    {myUsername.charAt(0).toUpperCase()}
                  </div>
                )}
                {localMuted && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center rounded-full">
                    <MicOff className="h-5 w-5 text-white" />
                  </div>
                )}
              </div>
              <span className="text-xs font-medium">You</span>
              <span className="text-xs text-muted-foreground">
                {localMuted ? "Muted" : "Active"}
              </span>
            </div>
            <Button
              onClick={toggleMute}
              variant="outline"
              size="sm"
              className="w-32"
            >
              {localMuted ? (
                <>
                  <MicOff className="h-3.5 w-3.5 mr-1.5" />
                  Unmute
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5 mr-1.5" />
                  Mute
                </>
              )}
            </Button>
          </div>

          {/* Remote participants */}
          <div className="space-y-3">
            {participantList.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">
                Waiting for other participants to join…
              </p>
            )}
            {participantList.map((p) => (
              <div
                key={p.userId}
                className="flex flex-col items-center gap-2"
              >
                <div className="relative group">
                  <div className="h-16 w-16 rounded-full bg-muted overflow-hidden border border-border">
                    {p.avatarUrl ? (
                      <img src={p.avatarUrl} alt={p.username} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center bg-orange-500/10 text-orange-600 text-sm font-semibold">
                        {p.username.charAt(0).toUpperCase()}
                      </div>
                    )}
                    {p.isMuted && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center rounded-full">
                        <MicOff className="h-5 w-5 text-white" />
                      </div>
                    )}
                    {p.isSpeaking && (
                      <div className="absolute -top-2 -right-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                    )}
                  </div>
                  <span className="text-xs font-medium">{p.username}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.isMuted ? "Muted" : p.isSpeaking ? "Speaking" : "Active"}
                  </span>
                </div>
                {!p.isMuted && (
                  <Button
                    onClick={() => {
                      // Remote mute is handled by the remote user
                      toast({
                        title: "Cannot mute remote participant",
                        description: "Only the participant can mute themselves.",
                        variant: "destructive",
                      });
                    }}
                    variant="outline"
                    size="sm"
                    disabled
                    className="w-32 opacity-50"
                  >
                    Mute (remote)
                  </Button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <Badge variant="secondary">
              {participantList.length + 1} participant{participantList.length !== 0 ? "s" : ""}
            </Badge>
            <Button
              onClick={leaveCall}
              variant="outline"
              size="sm"
            >
              <PhoneOff className="h-3.5 w-3.5 mr-1.5" /> Leave Call
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
