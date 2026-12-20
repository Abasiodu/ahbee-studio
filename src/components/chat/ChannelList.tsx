"use client";

import { useEffect, useState, useCallback } from "react";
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

  // Modals state
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<ChatRoom | null>(null);
  const [membershipRoom, setMembershipRoom] = useState<ChatRoom | null>(null);
  const [shareRoom, setShareRoom] = useState<ChatRoom | null>(null);
  const [requestingRoomId, setRequestingRoomId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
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
    if (room.is_default) {
      toast({
        title: "Default channel",
        description: "Default channels cannot be deleted.",
        variant: "destructive",
      });
      return;
    }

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
        <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-orange-500 flex items-center justify-center text-white shrink-0">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-orange-950">Chat Room Administrator</p>
              <p className="text-[11px] text-orange-800">
                You can create channels, manage approvals, and edit membership policies.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            onClick={() => setCreateDialogOpen(true)}
            className="bg-orange-600 hover:bg-orange-700 text-white text-xs h-8 shadow-sm shrink-0"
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
                className={`group flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? "border-orange-500 bg-orange-50/80 shadow-sm"
                    : "border-border bg-card hover:border-orange-300 hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0 overflow-hidden">
                    {room.image_url ? (
                      <img src={room.image_url} alt={room.name} className="h-full w-full object-cover" />
                    ) : (
                      <Hash className="h-4 w-4 text-orange-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-foreground truncate">{room.name}</p>
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                        Default
                      </Badge>
                    </div>
                    {room.description && (
                      <p className="text-xs text-muted-foreground truncate max-w-sm">
                        {room.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    Open
                  </span>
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
                  className={`group flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? "border-orange-500 bg-orange-50/80 shadow-sm"
                      : "border-border bg-card hover:border-orange-300 hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0 overflow-hidden">
                      {room.image_url ? (
                        <img src={room.image_url} alt={room.name} className="h-full w-full object-cover" />
                      ) : isApprovalRequired ? (
                        <Lock className="h-4 w-4 text-amber-600" />
                      ) : (
                        <Hash className="h-4 w-4 text-orange-600" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground truncate">{room.name}</p>
                        {isApprovalRequired ? (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-amber-300 text-amber-800 bg-amber-50">
                            Private
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-stone-200">
                            Open
                          </Badge>
                        )}
                      </div>

                      {room.description && (
                        <p className="text-xs text-muted-foreground truncate max-w-sm">
                          {room.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions / Status on the right */}
                  <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {/* Admin Actions */}
                    {isAdmin ? (
                      <div className="flex items-center gap-1">
                        {isApprovalRequired && pendingCount > 0 && (
                          <span className="flex items-center gap-1 text-[11px] font-bold bg-amber-500 text-white px-2 py-0.5 rounded-full shadow-sm animate-pulse">
                            <Clock className="h-3 w-3" /> {pendingCount}
                          </span>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setMembershipRoom(room)}
                          className="h-7 px-2 text-xs text-stone-600 hover:text-stone-900"
                          title="Manage members & approvals"
                        >
                          <Users className="h-3.5 w-3.5 mr-1" />
                          <span className="hidden sm:inline">Members</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingRoom(room)}
                          className="h-7 w-7 p-0 text-stone-500 hover:text-stone-900"
                          title="Edit channel details"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => { setShareRoom(room); }}
                          className="h-7 w-7 p-0 text-stone-500 hover:text-stone-900"
                          title="Copy channel share link"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteRoom(room)}
                          className="h-7 w-7 p-0 text-stone-400 hover:text-destructive"
                          title="Delete channel"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      /* Regular User Status & Join Buttons */
                      <div>
                        {isMember ? (
                          <span className="flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
                            <Check className="h-3 w-3" /> Member
                          </span>
                        ) : isApprovalRequired ? (
                          requestStatus === "pending" ? (
                            <span className="flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
                              <Clock className="h-3 w-3" /> Pending
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={requestingRoomId === room.id}
                              onClick={(e) => handleRequestJoin(e, room)}
                              className="h-7 text-xs px-2.5 border-orange-300 text-orange-700 hover:bg-orange-50"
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
                            className="h-7 text-xs px-2.5"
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

      {/* Non-Admin Channel Creation Info */}
      {!isAdmin && (
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-xs text-stone-600 space-y-1">
          <p className="font-semibold text-stone-800">Channel Management Policy</p>
          <p className="leading-relaxed">
            New channels are created and maintained by the Chat Room administrator (Abasiodu Ben). For custom topic or client channel requests, contact the administrator.
          </p>
        </div>
      )}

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