"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Clock,
  CheckCircle2,
  X,
  Users,
  Hash,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { isChatAdmin, fetchChatRooms, type ChatRoom } from "@/lib/chat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

type CallRecord = {
  id: string;
  channel_id: string | null;
  direct_message_conversation_id: string | null;
  caller_id: string;
  call_type: string;
  status: "ongoing" | "ended" | "missed" | "rejected" | "no_answer";
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  participants: string[];
  created_at: string;
  // Joined
  channel_name: string | null;
  caller_username: string | null;
  caller_avatar_url: string | null;
};

type CallsSectionProps = {
  isAdmin: boolean;
  onStartCall: (channelId: string, channelName: string) => void;
  onJoinCall: (call: CallRecord) => void;
};

export function CallsSection({ isAdmin, onStartCall, onJoinCall }: CallsSectionProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [startDialogOpen, setStartDialogOpen] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<string | null>(null);
  const [historyCleared, setHistoryCleared] = useState(false);
  const loadVersion = useRef(0);

  const clearHistoryFromView = async () => {
    if (!user?.id || calls.length === 0) return;
    const { error } = await supabase.from("call_history_hidden").insert(
      calls.map((call) => ({ user_id: user.id, call_id: call.id })),
    );
    if (error) {
      toast({ title: "Could not clear call history", description: error.message, variant: "destructive" });
      return;
    }
    setHistoryCleared(true);
    setCalls([]);
  };

  const loadCalls = useCallback(async () => {
    if (!user?.id) return;
    const requestVersion = ++loadVersion.current;
    try {
      const { data, error } = await supabase
        .from("call_history")
        .select("*, chat_rooms(name)")
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;

      const [{ data: recipientRows }, { data: hiddenRows }] = await Promise.all([
        supabase.from("call_recipients").select("call_id, status").eq("user_id", user.id),
        supabase.from("call_history_hidden").select("call_id").eq("user_id", user.id),
      ]);
      const recipientStatus = new Map((recipientRows || []).map((row: any) => [row.call_id, row.status]));
      const hiddenCallIds = new Set((hiddenRows || []).map((row) => row.call_id));
      const enriched = (data || []).filter((row: any) => !hiddenCallIds.has(row.id) && (row.caller_id === user.id || recipientStatus.has(row.id))).map((row: any) => ({
        id: row.id,
        channel_id: row.channel_id,
        direct_message_conversation_id: row.direct_message_conversation_id,
        caller_id: row.caller_id,
        call_type: row.call_type,
        status: recipientStatus.get(row.id) === "missed" ? "missed" : recipientStatus.get(row.id) === "rejected" ? "rejected" : row.status,
        started_at: row.started_at,
        ended_at: row.ended_at,
        duration_seconds: row.duration_seconds ?? 0,
        participants: row.participants ?? [],
        created_at: row.created_at,
        channel_name: row.chat_rooms?.name || null,
        caller_username: row.caller_id === user?.id ? "You" : "A chat member",
        caller_avatar_url: null,
      }));

      if (requestVersion === loadVersion.current) {
        setCalls(enriched);
        if (enriched.length > 0) setHistoryCleared(false);
      }
    } catch (err: any) {
      if (requestVersion === loadVersion.current) {
        toast({
          title: "Could not load call history",
          description: err?.message || "Please refresh the page.",
          variant: "destructive",
        });
      }
    } finally {
      if (requestVersion === loadVersion.current) setLoading(false);
    }
  }, [user?.id, toast]);

  useEffect(() => {
    void loadCalls();

    const channel = supabase.channel("call-history-updates");
    channel
      .on("postgres_changes", { event: "*", schema: "public", table: "call_history" }, () => {
        void loadCalls();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "call_recipients", filter: `user_id=eq.${user?.id}` }, () => {
        void loadCalls();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadCalls]);

  useEffect(() => {
    setRoomsLoading(true);
    void fetchChatRooms()
      .then((fetched) => {
        setRooms(fetched);
      })
      .catch(() => {
        setRooms([]);
      })
      .finally(() => {
        setRoomsLoading(false);
      });
  }, []);

  const ongoingCalls = calls.filter((c) => c.status === "ongoing");
  const missedCalls = calls.filter((c) => c.status === "missed" || c.status === "no_answer");
  const endedCalls = calls.filter((c) => c.status === "ended");
  const rejectedCalls = calls.filter((c) => c.status === "rejected");

  const isMyCall = (call: CallRecord) => call.caller_id === user?.id;

  const formatTime = (iso: string) => {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  const handleStartCall = async () => {
    if (!isAdmin) {
      toast({
        title: "Administrator only",
        description: "Only the chat administrator can start voice calls.",
        variant: "destructive",
      });
      return;
    }
    setStartDialogOpen(true);
  };

  const handleConfirmStartCall = async () => {
    if (!selectedChannel) return;
    const room = rooms.find((r) => r.id === selectedChannel);
    if (!room) return;
    setStartDialogOpen(false);
    setSelectedChannel(null);
    onStartCall(room.id, room.name);
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case "ongoing": return <Phone className="h-4 w-4 text-orange-500" />;
      case "incoming": return <PhoneIncoming className="h-4 w-4 text-blue-500" />;
      case "outgoing": return <PhoneOutgoing className="h-4 w-4 text-blue-500" />;
      case "missed":
      case "no_answer": return <PhoneMissed className="h-4 w-4 text-destructive" />;
      case "ended": return <Phone className="h-4 w-4 text-muted-foreground" />;
      case "rejected": return <X className="h-4 w-4 text-muted-foreground" />;
      default: return <Clock className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case "ongoing": return "Ongoing";
      case "ended": return "Ended";
      case "missed":
      case "no_answer": return "Missed";
      case "rejected": return "Rejected";
      default: return status;
    }
  };

  const statusVariant = (status: string) => {
    switch (status) {
      case "ongoing": return "destructive";
      case "missed":
      case "no_answer": return "destructive";
      case "rejected": return "secondary";
      case "ended": return "outline";
      default: return "secondary";
    }
  };

  if (loading) {
    return (
      <div className="p-6 flex flex-col items-center justify-center h-64 space-y-3">
        <Loader2 className="h-6 w-6 animate-spin" />
        <p className="text-xs text-muted-foreground">Loading call history…</p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Calls</h2>
          <p className="text-muted-foreground text-sm">
            View and manage your voice call history.
          </p>
        </div>
        <div className="flex items-center gap-2 lg:ml-auto">
          {!historyCleared && calls.length > 0 && <Button type="button" variant="outline" onClick={clearHistoryFromView}>Clear History</Button>}
          {isAdmin && (
            <Button onClick={handleStartCall}>
              <Phone className="h-4 w-4 mr-2" /> Start Call
            </Button>
          )}
        </div>
      </div>

      {!historyCleared && <>
      {/* Quick stats */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <CardHeader className="flex flex-row items-center justify-between py-2">
            <div>
              <CardTitle className="text-sm font-medium">Total Calls</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">All voice calls</CardDescription>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold">{calls.length}</div>
            </div>
          </CardHeader>
        </Card>
        <Card className="p-4">
          <CardHeader className="flex flex-row items-center justify-between py-2">
            <div>
              <CardTitle className="text-sm font-medium">Missed</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">Unanswered calls</CardDescription>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold text-destructive">{missedCalls.length}</div>
            </div>
          </CardHeader>
        </Card>
        <Card className="p-4">
          <CardHeader className="flex flex-row items-center justify-between py-2">
            <div>
              <CardTitle className="text-sm font-medium">Ongoing</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">Active calls</CardDescription>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold text-orange-500">{ongoingCalls.length}</div>
            </div>
          </CardHeader>
        </Card>
      </div>

      {!isAdmin && (
        <Card className="p-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-orange-500" /> Channel Calls Are Admin-Started
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Only administrators can start shared channel calls. Any participant can start or receive a direct voice call from a two-person DM.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Call list */}
      <div className="space-y-1">
        <div className="flex items-center justify-between px-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Call History
          </h3>
          <span className="text-[11px] text-muted-foreground">({calls.length})</span>
        </div>

        {calls.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2">
            <Phone className="h-12 w-12 text-muted-foreground/40 mx-auto" />
            <p className="text-sm text-muted-foreground">No call history yet.</p>
            {isAdmin && (
              <p className="text-xs text-muted-foreground">
                Start a voice call from the Calls section.
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {calls.map((call) => (
              <div
                key={call.id}
                className="flex items-center justify-between p-3 rounded-xl border border-border hover:bg-muted/50 transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                    {statusIcon(call.status)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {call.channel_name ? `#${call.channel_name}` : "Direct Call"}
                      </p>
                      <Badge variant={statusVariant(call.status)} className="text-[10px] px-2 py-0.5 h-6">
                        {statusLabel(call.status)}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {isMyCall(call) ? "Outgoing" : "Incoming"} · {call.caller_username} · {formatDate(call.started_at)} · {formatTime(call.started_at)}
                    </p>
                    {call.duration_seconds > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Duration: {Math.floor(call.duration_seconds / 60)}m {call.duration_seconds % 60}s
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {call.status === "ongoing" && !isMyCall(call) && (
                    <Button size="sm" variant="outline" onClick={() => onJoinCall(call)}>
                      <Phone className="h-3 w-3 mr-1" /> Join
                    </Button>
                  )}
                  {call.status === "missed" || call.status === "no_answer" ? (
                    <Badge variant="destructive" className="text-[10px] px-2 py-0.5 h-6">
                      Missed
                    </Badge>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">
                      {formatTime(call.ended_at || call.started_at)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
      {historyCleared && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Call history cleared.</p>}

      {/* Start call dialog (admin only) */}
      <Dialog open={startDialogOpen} onOpenChange={setStartDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start Voice Call</DialogTitle>
            <DialogDescription>
              Select a channel to start a voice call. All members of that channel will be notified.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Channel</Label>
              <Select value={selectedChannel || ""} onValueChange={setSelectedChannel} disabled={roomsLoading}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a channel…" />
                </SelectTrigger>
                <SelectContent>
                  {roomsLoading ? (
                    <SelectItem value="loading" disabled className="text-xs text-muted-foreground">Loading channels…</SelectItem>
                  ) : rooms.length === 0 ? (
                    <SelectItem value="empty" disabled className="text-xs text-muted-foreground">No channels available</SelectItem>
                  ) : (
                    rooms.map((room) => (
                      <SelectItem key={room.id} value={room.id}>
                        #{room.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              Only members of the selected channel will receive the call notification.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setStartDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmStartCall}
              disabled={!selectedChannel || roomsLoading}
            >
              Start Call
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
