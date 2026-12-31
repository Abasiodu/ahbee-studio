"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import {
  fetchChatRooms,
  deleteChatRoom,
  requestToJoinChannel,
  joinOpenChannel,
  fetchUserMemberships,
  fetchUserJoinRequests,
  fetchPendingRequestCounts,
  isChatAdmin,
  type ChatRoom,
} from "@/lib/chat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Hash,
  Lock,
  Plus,
  Shield,
  Edit2,
  Trash2,
  Users,
  Clock,
  Sparkles,
  Check,
  AlertCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { AdminChannelDialog } from "@/components/chat/AdminChannelDialog";
import { ChannelMembershipDialog } from "@/components/chat/ChannelMembershipDialog";
import { ChannelShareDialog } from "@/components/chat/ChannelShareDialog";
import { Share2 } from "lucide-react";

type ChannelListProps = {
  onSelect: (roomId: string) => void;
  selectedRoomId?: string | null;
};

export function ChannelList({ onSelect, selectedRoomId }: ChannelListProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [memberships, setMemberships] = useState<Set<string>>(new Set());
  const [userRequests, setUserRequests] = useState<Record<string, "pending" | "approved" | "rejected">>({});
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const hasLoadedRef = useRef(false);

  // Modals state
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<ChatRoom | null>(null);
  const [membershipRoom, setMembershipRoom] = useState<ChatRoom | null>(null);
  const [shareRoom, setShareRoom] = useState<ChatRoom | null>(null);
  const [requestingRoomId, setRequestingRoomId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!hasLoadedRef.current) setLoading(true);
    try {
      const [fetchedRooms, adminStatus] = await Promise.all([
        fetchChatRooms(),
        isChatAdmin().catch(() => false),
      ]);

      setRooms(fetchedRooms);
      setIsAdmin(adminStatus);

      if (user?.id) {
        const [userMems, requests] = await Promise.all([
          fetchUserMemberships(user.id).catch(() => []),
          fetchUserJoinRequests(user.id).catch(() => ({})),
        ]);
        setMemberships(new Set(userMems));
        setUserRequests(requests);
      }

      if (adminStatus) {
        const counts = await fetchPendingRequestCounts().catch(() => ({}));
        setPendingCounts(counts);
      }
    } catch (err: any) {
      toast({
        title: "Could not load channels",
        description: err?.message || "Please refresh the page.",
        variant: "destructive",
      });
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [user?.id, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const channel = supabase
      .channel("chat-room-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_rooms" }, () => {
        void loadAll();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadAll]);

  const handleDeleteRoom = async (room: ChatRoom) => {
    if (!window.confirm(`Are you sure you want to delete #${room.name}? All messages and member records will be permanently removed.`)) {
      return;
    }

    try {
      await deleteChatRoom(room.id);
      toast({ title: "Channel deleted", description: `#${room.name} has been deleted.` });
      void loadAll();
    } catch (err: any) {
      toast({
        title: "Delete failed",
        description: err?.message || "Could not delete channel.",
        variant: "destructive",
      });
    }
  };

  const handleRequestJoin = async (e: React.MouseEvent, room: ChatRoom) => {
    e.stopPropagation();
    if (!user) return;
    setRequestingRoomId(room.id);

    try {
      if (room.membership_policy === "open") {
        await joinOpenChannel(room.id, user.id);
        setMemberships((prev) => new Set([...prev, room.id]));
        toast({ title: "Joined channel", description: `You are now a member of #${room.name}.` });
        onSelect(room.id);
      } else {
        await requestToJoinChannel(room.id, user.id);
        setUserRequests((prev) => ({ ...prev, [room.id]: "pending" }));
        toast({
          title: "Join request submitted",
          description: `Your request to join #${room.name} has been sent to the administrator.`,
        });
      }
    } catch (err: any) {
      toast({
        title: "Request failed",
        description: err?.message || "Could not submit join request.",
        variant: "destructive",
      });
    } finally {
      setRequestingRoomId(null);
    }
  };

  const handleChannelClick = (room: ChatRoom) => {
    // Default channels are open to all
    if (isAdmin || (room.visibility === "public" && room.membership_policy === "open")) {
      onSelect(room.id);
      return;
    }

    // Open channels can be joined automatically

    // Approval-required channel
    const isMember = memberships.has(room.id);
    if (isMember) {
      onSelect(room.id);
      return;
    }

    const requestStatus = userRequests[room.id];
    if (requestStatus === "pending") {
      toast({
        title: "Approval pending",
        description: "Your join request is awaiting administrator approval. You will receive access once approved.",
      });
    } else {
      toast({
        title: "Membership required",
        description: "This is a private channel. Click 'Request to Join' to ask the administrator for access.",
      });
    }
  };

  const defaultRooms = rooms.filter((r) => r.is_default);
  const customRooms = rooms.filter((r) => !r.is_default);

  if (loading) {
    return (
      <div className="p-6 flex flex-col items-center justify-center h-64 space-y-3">
        <div className="h-6 w-6 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
        <p className="text-xs text-muted-foreground">Loading channels…</p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-6">
      {/* Admin Quick Action Banner */}
      {isAdmin && (
        <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shrink-0">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-foreground">Chat Room Administrator</p>
              <p className="text-[11px] text-muted-foreground">
                You can create channels, manage approvals, and edit membership policies.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            onClick={() => setCreateDialogOpen(true)}
            className="h-10 w-full shrink-0 bg-primary text-primary-foreground shadow-sm sm:w-auto"
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> New Channel
          </Button>
        </div>
      )}

      {/* Default Channels Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Default Channels
            </span>
            <span className="text-[11px] text-muted-foreground">({defaultRooms.length})</span>
          </div>
          <span className="text-[11px] text-muted-foreground">Open to everyone</span>
        </div>

        <div className="space-y-1">
          {defaultRooms.map((room) => {
            const isSelected = selectedRoomId === room.id;
            return (
              <div
                key={room.id}
                onClick={() => handleChannelClick(room)}
                className={`group flex min-w-0 flex-col items-stretch gap-2 rounded-xl border p-2.5 transition-all cursor-pointer sm:flex-row sm:items-center sm:justify-between ${
                  isSelected
                    ? "border-primary bg-primary/10 shadow-sm"
                    : "border-border bg-card hover:border-primary/50 hover:bg-muted/40"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0 overflow-hidden">
                    {room.image_url ? (
                      <img src={room.image_url} alt={room.name} className="h-full w-full object-cover" />
                    ) : (
                      <Hash className="h-4 w-4 text-orange-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="min-w-0 break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere] sm:truncate">{room.name}</p>
                      <Badge variant="secondary" className="h-5 max-w-full shrink-0 px-1.5 text-[10px]">
                        Default
                      </Badge>
                    </div>
                    {room.description && (
                      <p className="min-w-0 max-w-full break-words text-xs text-muted-foreground [overflow-wrap:anywhere] sm:line-clamp-2">
                        {room.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-1 sm:w-auto sm:shrink-0" onClick={(event) => event.stopPropagation()}>
                  {isAdmin ? (
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteRoom(room)} className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive" title="Delete channel" aria-label={`Delete ${room.name} channel`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : (
                    <span className="max-w-full rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-center text-[11px] font-medium text-emerald-800 dark:text-emerald-200">Open</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Channels Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Custom Channels
            </span>
            <span className="text-[11px] text-muted-foreground">({customRooms.length})</span>
          </div>

          {!isAdmin && (
            <span className="text-[11px] text-muted-foreground">
              Admin managed
            </span>
          )}
        </div>

        {customRooms.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center space-y-2">
            <p className="text-xs text-muted-foreground">No custom channels created yet.</p>
            {isAdmin ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCreateDialogOpen(true)}
                className="text-xs"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> Create the first custom channel
              </Button>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                The administrator (Abasiodu Ben) can create custom channels here.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            {customRooms.map((room) => {
              const isSelected = selectedRoomId === room.id;
              const isMember = memberships.has(room.id);
              const requestStatus = userRequests[room.id];
              const pendingCount = pendingCounts[room.id] || 0;
              const isApprovalRequired = room.membership_policy === "approval_required";

              return (
                <div
                  key={room.id}
                  onClick={() => handleChannelClick(room)}
                  className={`group flex min-w-0 flex-col items-stretch gap-2 rounded-xl border p-2.5 transition-all cursor-pointer sm:flex-row sm:items-center sm:justify-between ${
                    isSelected
                      ? "border-primary bg-primary/10 shadow-sm"
                      : "border-border bg-card hover:border-primary/50 hover:bg-muted/40"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0 overflow-hidden">
                      {room.image_url ? (
                        <img src={room.image_url} alt={room.name} className="h-full w-full object-cover" />
                      ) : isApprovalRequired ? (
                        <Lock className="h-4 w-4 text-amber-600" />
                      ) : (
                        <Hash className="h-4 w-4 text-orange-600" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="min-w-0 break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere] sm:truncate">{room.name}</p>
                        {isApprovalRequired ? (
                          <Badge variant="outline" className="h-5 max-w-full shrink-0 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-800 dark:text-amber-200">
                            Private
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="h-5 max-w-full shrink-0 border-emerald-500/30 bg-emerald-500/10 px-1.5 text-[10px] text-emerald-800 dark:text-emerald-200">
                            Open
                          </Badge>
                        )}
                      </div>

                      {room.description && (
                        <p className="min-w-0 max-w-full break-words text-xs text-muted-foreground [overflow-wrap:anywhere] sm:line-clamp-2">
                          {room.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions / Status on the right */}
                  <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-1 sm:w-auto sm:shrink-0" onClick={(e) => e.stopPropagation()}>
                    {/* Admin Actions */}
                    {isAdmin ? (
                      <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-1 sm:w-auto">
                        {isApprovalRequired && pendingCount > 0 && (
                          <span className="flex items-center gap-1 text-[11px] font-bold bg-amber-500 text-white px-2 py-0.5 rounded-full shadow-sm animate-pulse">
                            <Clock className="h-3 w-3" /> {pendingCount}
                          </span>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setMembershipRoom(room)}
                          className="h-9 min-w-9 px-2 text-muted-foreground hover:text-foreground"
                          title="Manage members & approvals"
                          aria-label="Manage members and approvals"
                        >
                          <Users className="h-3.5 w-3.5 mr-1" />
                          <span className="hidden sm:inline">Members</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingRoom(room)}
                          className="h-9 w-9 p-0 text-muted-foreground hover:text-foreground"
                          title="Edit channel details"
                          aria-label={`Edit ${room.name} channel`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => { setShareRoom(room); }}
                          className="h-9 w-9 p-0 text-muted-foreground hover:text-foreground"
                          title="Copy channel share link"
                          aria-label={`Share ${room.name} channel`}
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteRoom(room)}
                          className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive"
                          title="Delete channel"
                          aria-label={`Delete ${room.name} channel`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      /* Regular User Status & Join Buttons */
                      <div className="flex w-full min-w-0 justify-end">
                        {isMember ? (
                          <span className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-center text-[11px] font-medium text-emerald-800 dark:text-emerald-200">
                            <Check className="h-3 w-3 shrink-0" /> Member
                          </span>
                        ) : isApprovalRequired ? (
                          requestStatus === "pending" ? (
                            <span className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-center text-[11px] font-medium text-amber-800 dark:text-amber-200">
                              <Clock className="h-3 w-3" /> Pending
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={requestingRoomId === room.id}
                              onClick={(e) => handleRequestJoin(e, room)}
                              className="h-auto min-h-9 max-w-full whitespace-normal border-primary/40 px-3 py-2 text-left leading-tight text-primary"
                            >
                              <Lock className="h-3 w-3 mr-1" /> Request to Join
                            </Button>
                          )
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={requestingRoomId === room.id}
                            onClick={(e) => handleRequestJoin(e, room)}
                            className="h-9 max-w-full px-3"
                          >
                            Join
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dialogs */}
      <AdminChannelDialog
        open={createDialogOpen || !!editingRoom}
        onOpenChange={(open) => {
          if (!open) {
            setCreateDialogOpen(false);
            setEditingRoom(null);
          }
        }}
        onSuccess={() => void loadAll()}
        editingRoom={editingRoom}
      />

      {membershipRoom && (
        <ChannelMembershipDialog
          open={!!membershipRoom}
          onOpenChange={(open) => {
            if (!open) setMembershipRoom(null);
          }}
          roomId={membershipRoom.id}
          roomName={membershipRoom.name}
          membershipPolicy={membershipRoom.membership_policy}
          onSuccess={() => void loadAll()}
        />
      )}

      {shareRoom && (
        <ChannelShareDialog
          open={!!shareRoom}
          onOpenChange={(open) => {
            if (!open) setShareRoom(null);
          }}
          room={shareRoom}
          onSuccess={() => void loadAll()}
        />
      )}
    </div>
  );
}