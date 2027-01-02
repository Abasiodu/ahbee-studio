import { useEffect, useState } from "react";
import { MoreHorizontal, Paperclip, Reply, Share2 } from "lucide-react";
import { AvatarWithUsername } from "@/components/chat/AvatarWithUsername";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/lib/supabase";
import type { ChatMessage } from "@/lib/chat";
import { VoiceNotePlayer } from "@/components/chat/VoiceNotePlayer";

function Attachment({ path, image }: { path: string; image: boolean }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let active = true;
    if (/^[a-f0-9-]{36}\/(room|dm)\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(png|jpeg|webp|pdf)$/.test(path)) {
      void supabase.storage.from("chat-attachments").createSignedUrl(path, 300).then(({ data }) => { if (active) setUrl(data?.signedUrl); });
    }
    return () => { active = false; };
  }, [path]);
  if (!url) return <p className="text-xs opacity-75">Attachment unavailable</p>;
  return image ? <img src={url} alt="Message attachment" className="mt-2 max-h-64 max-w-full rounded-xl object-contain" loading="lazy" /> : <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 underline"><Paperclip className="size-4" /> Open attachment</a>;
}

export function MessageItem({ message, currentUserId, onReply, onReact, onEdit, onDelete, onShare, onBlockUser, reportScope, isAdmin = false }: {
  message: ChatMessage;
  currentUserId: string;
  onReply?: (message: ChatMessage) => void;
  onReact?: (message: ChatMessage, emoji: string) => void;
  onEdit?: (message: ChatMessage) => void;
  onDelete?: (message: ChatMessage) => void;
  onShare?: (message: ChatMessage) => void;
  onBlockUser?: (userId: string) => void;
  reportScope?: "room" | "dm";
  isAdmin?: boolean;
}) {
  const own = message.user_id === currentUserId;
  const [reportOpen, setReportOpen] = useState(false);
  const [reportStatus, setReportStatus] = useState("");
  const [reason, setReason] = useState("inappropriate");
  return <article className={`group flex min-w-0 items-start gap-2.5 ${own ? "flex-row-reverse" : ""}`}>
    <div className="shrink-0 pt-0.5"><AvatarWithUsername username={message.username} avatarUrl={message.avatar_url} size="md" className="ring-2 ring-background" /></div>
    <div className={`min-w-0 max-w-[calc(100%-2.75rem)] flex-1 ${own ? "text-right" : ""}`}>
      <header className={`mb-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-tight ${own ? "justify-end" : ""}`}>
        <strong className="min-w-0 break-words font-semibold text-foreground [overflow-wrap:anywhere]">{own ? "You" : message.username || "Member"}</strong>
        <time className="shrink-0 text-[10px] text-muted-foreground" dateTime={message.created_at} title={new Date(message.created_at).toLocaleString()}>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
        {!message.deleted_at && ((own && (onEdit || onDelete)) || (isAdmin && onDelete) || (!own && reportScope) || onShare) && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-7 rounded-lg opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100" aria-label="Message options"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent>
          {onShare && <DropdownMenuItem onClick={() => onShare(message)}><Share2 className="mr-2 size-4" />Share post</DropdownMenuItem>}
          {own && onEdit && <DropdownMenuItem onClick={() => onEdit(message)}>Edit message</DropdownMenuItem>}
          {onDelete && (own || isAdmin) && <DropdownMenuItem onClick={() => onDelete(message)}>Delete message</DropdownMenuItem>}
          {!own && reportScope && <DropdownMenuItem onClick={() => { setReportStatus(""); setReportOpen(true); }}>Report message</DropdownMenuItem>}
          {!own && onBlockUser && <DropdownMenuItem className="text-destructive" onClick={() => onBlockUser(message.user_id)}>Block user</DropdownMenuItem>}
        </DropdownMenuContent></DropdownMenu>}
      </header>
      <div className={`inline-block max-w-full rounded-2xl px-3.5 py-2.5 text-left text-sm leading-relaxed shadow-[0_1px_2px_hsl(var(--foreground)/0.06)] ${message.deleted_at ? "bg-muted text-muted-foreground italic" : message.announcement ? "rounded-tl-md border border-primary/25 bg-primary/[0.08] text-foreground" : own ? "rounded-tr-md bg-primary text-primary-foreground" : "rounded-tl-md border border-border/70 bg-card text-card-foreground"}`}>
        {message.deleted_at ? <p className="break-words [overflow-wrap:anywhere]">This message was deleted.</p> : <>
          {(message.pinned || message.announcement) && <p className={`mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${message.announcement ? "text-primary" : "opacity-75"}`}>{message.announcement ? "Announcement" : "Pinned message"}</p>}
          {message.parent_message_id && <p className="mb-1 flex items-center gap-1 text-xs opacity-75"><Reply className="size-3 shrink-0" /> Reply</p>}
          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.content}</p>
          {message.image_url && <Attachment path={message.image_url} image />}
          {message.file_url && message.file_type !== "audio/webm" && !message.voice_url && <Attachment path={message.file_url} image={false} />}
          {message.file_type === "audio/webm" && message.voice_url && <VoiceNotePlayer voiceUrl={message.voice_url} duration={message.voice_duration ?? 0} className="mt-2" />}
          {message.file_type === "audio/webm" && !message.voice_url && <p className="mt-2 text-xs text-destructive">Voice note unavailable.</p>}
        </>}
      </div>
      {!message.deleted_at && (onReply || onReact) && <div className={`mt-0.5 flex flex-wrap items-center gap-1 ${own ? "justify-end" : ""}`}>
        {onReact && <Popover><PopoverTrigger asChild><Button variant={message.user_reaction ? "secondary" : "ghost"} className="h-8 rounded-full px-2 text-xs" size="sm" aria-label="Add reaction">{message.user_reaction || "☺"} {message.reaction_count || ""}</Button></PopoverTrigger><PopoverContent align={own ? "end" : "start"} className="w-auto rounded-2xl p-1.5"><div className="flex gap-1" aria-label="Choose reaction">{["👍", "❤️", "😂", "🎉", "🤔", "👏"].map((emoji) => <button type="button" key={emoji} aria-label={`React ${emoji}`} onClick={() => onReact(message, emoji)} className="grid size-9 place-items-center rounded-xl text-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{emoji}</button>)}</div></PopoverContent></Popover>}
        {onReply && <Button variant="ghost" className="h-8 rounded-full px-2 text-xs" size="sm" onClick={() => onReply(message)}>Reply</Button>}
      </div>}
    </div>
    <Dialog open={reportOpen} onOpenChange={setReportOpen}><DialogContent><DialogHeader><DialogTitle>Report message</DialogTitle><DialogDescription>Only authorized moderators will receive the report and this message’s text.</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={async (event) => { event.preventDefault(); if (!reportScope) return; const { error } = await supabase.rpc("report_community_message", { message: message.id, message_scope: reportScope, report_reason: reason }); setReportStatus(error ? "Could not submit this report." : "Reported to moderators."); }}>
        <label className="block text-sm">Reason <select className="ml-2 rounded-md border bg-background p-2" value={reason} onChange={(event) => setReason(event.target.value)}><option value="inappropriate">Inappropriate message</option><option value="harassment">Harassment</option><option value="spam">Spam</option><option value="scam">Scam / fraud</option><option value="abuse">Abusive user</option><option value="attachment">Inappropriate attachment</option></select></label>
        {reportStatus && <p role="status" className="text-sm">{reportStatus}</p>}<Button type="submit" disabled={reportStatus === "Reported to moderators."}>Submit report</Button>
      </form>
    </DialogContent></Dialog>
  </article>;
}
