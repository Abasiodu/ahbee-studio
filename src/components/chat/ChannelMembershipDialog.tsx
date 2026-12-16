"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, UserPlus, UserMinus, Clock, ShieldCheck, Mail, Users } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  fetchChannelMembers,
  fetchChannelJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
  addChannelMember,
  removeChannelMember,
  isChatAdmin,
} from "@/lib/chat";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type ChannelMembershipDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomId: string;
  roomName: string;
  membershipPolicy: string;
  onSuccess: () => void;
};

export function ChannelMembershipDialog({
  open,
  onOpenChange,
  roomId,
  roomName,
  membershipPolicy,
  onSuccess,
}: ChannelMembershipDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [membersData, requestsData] = await Promise.all([
        fetchChannelMembers(roomId),
        membershipPolicy === "approval_required" ? fetchChannelJoinRequests(roomId) : Promise.resolve([] as any[]),
      ]);
      setMembers(membersData);
      setJoinRequests(requestsData);
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not load channel members.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [roomId, membershipPolicy, toast]);

  useEffect(() => {
    if (open && isAdmin === null) {
      void isChatAdmin().then(setIsAdmin);
    }
    if (open) {
      void loadData();
    }
  }, [open, loadData]);

  if (!isAdmin) {
    return null;
  }

  const filteredMembers = members.filter((m) =>
    m.username?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const username = formData.get("username") as string;
    if (!username.trim()) return;

    try {
      // Search for the user by username
      const { searchUsersByUsername } = await import("@/lib/chat");
      const users = await searchUsersByUsername(username.trim());
      if (users.length === 0) {
        toast({ title: "User not found", description: "No user with that username exists.", variant: "destructive" });
        return;
      }
      const targetUser = users[0];

      // Check if already a member
      if (members.some((m) => m.user_id === targetUser.id)) {
        toast({ title: "Already a member", description: "This user is already in the channel.", variant: "destructive" });
        return;
      }

      await addChannelMember(roomId, targetUser.id);
      toast({ title: "Member added" });
      (e.currentTarget as HTMLFormElement).reset();
      void loadData();
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not add member.", variant: "destructive" });
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!window.confirm("Remove this member from the channel?")) return;
    try {
      await removeChannelMember(roomId, userId);
      toast({ title: "Member removed" });
      void loadData();
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not remove member.", variant: "destructive" });
    }
  };

  const handleApprove = async (requestId: string) => {
    if (!user) return;
    try {
      await approveJoinRequest(requestId, user.id);
      toast({ title: "Join request approved" });
      void loadData();
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not approve request.", variant: "destructive" });
    }
  };

  const handleReject = async (requestId: string) => {
    if (!user) return;
    try {
      await rejectJoinRequest(requestId, user.id);
      toast({ title: "Join request rejected" });
      void loadData();
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Could not reject request.", variant: "destructive" });
    }
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Manage {roomName}</DialogTitle>
          <DialogDescription>
            View members, approve join requests, and manage channel access.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          {/* Pending join requests */}
          {membershipPolicy === "approval_required" && (
            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Pending join requests ({joinRequests.length})
                </h2>
              </div>
              {joinRequests.length === 0 ? (
                <div className="text-center py-4 text-sm text-muted-foreground">
                  No pending requests.
                </div>
              ) : (
                <div className="space-y-2">
                  {joinRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-background"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-muted overflow-hidden flex items-center justify-center">
                          {req.avatar_url ? (
                            <img src={req.avatar_url} alt={req.username} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-xs font-semibold text-orange-600 bg-orange-500/10">
                              {req.username?.charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium">{req.username}</p>
                          <p className="text-xs text-muted-foreground">
                            Requested {new Date(req.requested_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleApprove(req.id)}
                          className="bg-green-600 text-white hover:bg-green-700 px-3"
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReject(req.id)}
                          className="px-3"
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Members list */}
          <section>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Members ({members.length})
              </h2>
            </div>

            {/* Add member (only for open channels or admin direct add) */}
            <form onSubmit={handleAddMember} className="flex gap-2 mb-4">
              <Input
                placeholder="Search users by username…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Button type="submit" disabled={!searchQuery.trim()}>
                <UserPlus className="h-4 w-4" />
              </Button>
            </form>

            {loading ? (
              <div className="h-32 flex items-center justify-center">
                <div className="h-4 w-12 rounded-full bg-muted animate-pulse" />
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="text-center py-4 text-sm text-muted-foreground">
                No members found.
              </div>
            ) : (
              <div className="space-y-1">
                {filteredMembers.map((member) => (
                  <div
                    key={member.user_id}
                    className="flex items-center justify-between p-3 rounded-lg border border-border bg-background"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-full bg-muted overflow-hidden flex items-center justify-center">
                        {member.avatar_url ? (
                          <img src={member.avatar_url} alt={member.username} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-xs font-semibold text-orange-600 bg-orange-500/10">
                            {member.username?.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{member.username}</p>
                        <p className="text-xs text-muted-foreground">
                          Joined {new Date(member.joined_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRemoveMember(member.user_id)}
                      className="px-3"
                    >
                      <UserMinus className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}