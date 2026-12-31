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
import { UserPlus, UserMinus, ShieldCheck, Search, Check, X } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  fetchChannelMembers,
  fetchChannelJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
  addChannelMember,
  removeChannelMember,
  searchUsersByUsername,
  isChatAdmin,
  type ChannelMember,
  type ChannelJoinRequest,
} from "@/lib/chat";
import { Badge } from "@/components/ui/badge";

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
  const [members, setMembers] = useState<ChannelMember[]>([]);
  const [joinRequests, setJoinRequests] = useState<ChannelJoinRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [memberFilter, setMemberFilter] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [searchingUser, setSearchingUser] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    try {
      const [membersData, requestsData] = await Promise.all([
        fetchChannelMembers(roomId),
        membershipPolicy === "approval_required"
          ? fetchChannelJoinRequests(roomId)
          : Promise.resolve([] as ChannelJoinRequest[]),
      ]);
      setMembers(membersData);
      setJoinRequests(requestsData);
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Could not load channel members.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [roomId, membershipPolicy, toast]);

  useEffect(() => {
    if (open) {
      isChatAdmin()
        .then(setIsAdmin)
        .catch(() => setIsAdmin(false));
      void loadData();
    }
  }, [open, loadData]);

  const filteredMembers = members.filter((m) =>
    (m.username || "").toLowerCase().includes(memberFilter.toLowerCase())
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = newUsername.trim();
    if (!query) return;

    setSearchingUser(true);
    try {
      const users = await searchUsersByUsername(query);
      const match = users.find(
        (u) => (u.username || "").toLowerCase() === query.toLowerCase()
      ) || users[0];

      if (!match) {
        toast({
          title: "User not found",
          description: `No user found matching "${query}".`,
          variant: "destructive",
        });
        return;
      }

      if (members.some((m) => m.user_id === match.id)) {
        toast({
          title: "Already a member",
          description: `@${match.username} is already a member of this channel.`,
        });
        return;
      }

      await addChannelMember(roomId, match.id);
      toast({
        title: "Member added",
        description: `@${match.username} has been added to #${roomName}.`,
      });
      setNewUsername("");
      void loadData();
      onSuccess();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Could not add member.",
        variant: "destructive",
      });
    } finally {
      setSearchingUser(false);
    }
  };

  const handleRemoveMember = async (userId: string, username: string | null) => {
    if (!window.confirm(`Remove ${username ? `@${username}` : "this user"} from #${roomName}?`)) {
      return;
    }
    setActionInProgress(userId);
    try {
      await removeChannelMember(roomId, userId);
      toast({ title: "Member removed", description: "The user was removed from the channel." });
      void loadData();
      onSuccess();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Could not remove member.",
        variant: "destructive",
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleApprove = async (req: ChannelJoinRequest) => {
    if (!user) return;
    setActionInProgress(req.id);
    try {
      await approveJoinRequest(req.id);
      toast({
        title: "Request approved",
        description: `@${req.username || "User"} is now an approved member of #${roomName}.`,
      });
      void loadData();
      onSuccess();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Could not approve join request.",
        variant: "destructive",
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleReject = async (req: ChannelJoinRequest) => {
    if (!user) return;
    setActionInProgress(req.id);
    try {
      await rejectJoinRequest(req.id);
      toast({
        title: "Request rejected",
        description: `Join request from @${req.username || "User"} was rejected.`,
      });
      void loadData();
      onSuccess();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Could not reject request.",
        variant: "destructive",
      });
    } finally {
      setActionInProgress(null);
    }
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex min-h-0 w-[calc(100%-1rem)] max-h-[calc(100dvh-1rem)] max-w-2xl flex-col overflow-y-auto sm:max-h-[85dvh]">
        <DialogHeader>
          <DialogTitle className="flex min-w-0 items-start gap-2 break-words [overflow-wrap:anywhere]">
            <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
            Manage Membership: #{roomName}
          </DialogTitle>
          <DialogDescription>
            {membershipPolicy === "approval_required"
              ? "Review pending join requests and manage approved members for this private channel."
              : "View and manage members who have joined this open channel."}
          </DialogDescription>
        </DialogHeader>

        {isAdmin === false ? (
          <div className="py-8 text-center text-sm text-destructive">
            Only administrators can manage channel memberships.
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain pr-1">
            {/* Join Requests Section (Only for approval-required channels) */}
            {membershipPolicy === "approval_required" && (
              <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-3 sm:p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere]">Pending Join Requests</span>
                    <Badge variant="secondary" className="bg-orange-200 text-orange-900 font-bold">
                      {joinRequests.length}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Non-approved users cannot read private messages.
                  </span>
                </div>

                {joinRequests.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic py-2">
                    No pending join requests at this time.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {joinRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0 overflow-hidden">
                            {req.avatar_url ? (
                              <img src={req.avatar_url} alt={req.username || ""} className="h-full w-full object-cover" />
                            ) : (
                              (req.username || "U").charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                              @{req.username || "anonymous"}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Requested {new Date(req.requested_at).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                          <Button
                            size="sm"
                            disabled={actionInProgress === req.id}
                            onClick={() => handleApprove(req)}
                            className="h-10 bg-green-600 hover:bg-green-700 text-white text-xs px-2.5"
                          >
                            <Check className="h-3.5 w-3.5 mr-1" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actionInProgress === req.id}
                            onClick={() => handleReject(req)}
                            className="h-10 text-xs px-2.5 text-foreground hover:text-destructive"
                          >
                            <X className="h-3.5 w-3.5 mr-1" /> Reject
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Direct Member Addition */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Add Member Directly
              </label>
              <form onSubmit={handleAddMember} className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="Enter exact username (e.g. johndoe)…"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="text-sm"
                />
                <Button
                  type="submit"
                  disabled={searchingUser || !newUsername.trim()}
                  className="min-h-10 shrink-0 bg-primary text-primary-foreground sm:w-auto"
                >
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  {searchingUser ? "Adding…" : "Add"}
                </Button>
              </form>
            </div>

            {/* Current Members List */}
            <div className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Channel Members
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {members.length}
                  </Badge>
                </div>

                <div className="relative w-full min-w-0 sm:w-44">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Filter members…"
                    value={memberFilter}
                    onChange={(e) => setMemberFilter(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>

              {loading ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  Loading members…
                </div>
              ) : filteredMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  {members.length === 0
                    ? "No individual members recorded yet (default channels allow all registered users automatically)."
                    : "No members match your filter."}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {filteredMembers.map((member) => (
                    <div
                      key={member.user_id}
                      className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-background p-2 transition-colors hover:bg-muted/40"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center text-xs font-semibold overflow-hidden shrink-0">
                          {member.avatar_url ? (
                            <img src={member.avatar_url} alt={member.username || ""} className="h-full w-full object-cover" />
                          ) : (
                            (member.username || "U").charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="break-words text-xs font-medium text-foreground [overflow-wrap:anywhere]">
                            @{member.username || "anonymous"}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            Joined {new Date(member.joined_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={actionInProgress === member.user_id}
                        onClick={() => handleRemoveMember(member.user_id, member.username)}
                        className="h-7 px-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        title="Remove member"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="pt-2 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}