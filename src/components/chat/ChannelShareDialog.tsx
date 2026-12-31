"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Copy, ExternalLink, Link, X, MessageCircle } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { channelInviteLink } from "@/lib/links";
import {
  generateShareToken,
  revokeShareToken,
  type ChatRoom,
} from "@/lib/chat";

type ChannelShareDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  room: ChatRoom;
  onSuccess: () => void;
};

export function ChannelShareDialog({
  open,
  onOpenChange,
  room,
  onSuccess,
}: ChannelShareDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [token, setToken] = useState(room.share_token || "");
  const [copying, setCopying] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    setToken(room.share_token || "");
  }, [room.share_token]);

  const fullLink = token ? channelInviteLink(token) : "";

  async function handleGenerate() {
    if (!user) return;
    setGenerating(true);
    try {
      const nextToken = await generateShareToken(room.id);
      setToken(nextToken);
      toast({ title: "Share link created", description: `Share this link to invite people to #${room.name}.` });
      onSuccess();
    } catch (err: any) {
      toast({ title: "Failed", description: err?.message || "Could not generate share link.", variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  }

  async function handleRevoke() {
    setRevoking(true);
    try {
      await revokeShareToken(room.id);
      setToken("");
      toast({ title: "Share link revoked", description: `The invite link for #${room.name} is no longer valid.` });
      onSuccess();
    } catch (err: any) {
      toast({ title: "Failed", description: err?.message || "Could not revoke share link.", variant: "destructive" });
    } finally {
      setRevoking(false);
    }
  }

  async function handleCopy() {
    if (!fullLink) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(fullLink);
      toast({ title: "Copied", description: "Channel link copied to clipboard." });
    } catch {
      toast({ title: "Copy failed", description: "Could not copy to clipboard.", variant: "destructive" });
    } finally {
      setCopying(false);
    }
  }

  function handleShareEmail() {
    if (!fullLink) return;
    const subject = `Join #${room.name} on Ahbee AI`;
    const body = `Check out this channel: ${fullLink}`;
    const mailtoUrl = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailtoUrl;
  }

  if (!open) return null;

  const hasLink = Boolean(token);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] max-h-[calc(100dvh-1rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words [overflow-wrap:anywhere]">Share Channel</DialogTitle>
          <DialogDescription>
            Invite people to #{room.name} with a shareable link. Anyone with the link can read messages; they’ll be asked to sign up to join the conversation.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {hasLink ? (
            <div className="space-y-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
                <Link className="h-4 w-4 shrink-0 text-primary" />
                <a
                  href={fullLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 flex-1 break-all text-sm font-medium text-primary underline underline-offset-2 hover:text-foreground"
                >
                  {fullLink.replace(/^https?:\/\//, "")}
                </a>
                <Button
                  size="sm"
                  onClick={handleCopy}
                  disabled={copying}
                  className="shrink-0"
                >
                  {copying ? "Copied!" : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Short link — anyone who opens it can read messages in this channel.</span>
              </div>
            </div>
          ) : (
            <Button
              onClick={handleGenerate}
              disabled={generating}
              className="w-full bg-orange-600 hover:bg-orange-700 text-white"
            >
              {generating ? "Generating..." : (
                <>
                  <MessageCircle className="h-4 w-4 mr-2" /> Create Share Link
                </>
              )}
            </Button>
          )}

          {hasLink && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleShareEmail}
                className="flex-1 text-xs"
              >
                <MailIcon className="h-3.5 w-3.5 mr-1.5" /> Share via Email
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRevoke}
                disabled={revoking}
                className="text-xs text-destructive hover:bg-destructive"
              >
                {revoking ? "Revoking..." : (
                  <>
                    <X className="h-3.5 w-3.5 mr-1.5" /> Revoke Link
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MailIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </svg>
  );
}
