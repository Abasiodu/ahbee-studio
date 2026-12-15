"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Mail,
  Globe,
  Search,
  Share2,
  Camera,
  Music2,
  Briefcase,
  Loader2,
  ShieldCheck,
} from "lucide-react";

export type ConnectChoice =
  | "google_analytics"
  | "google_search_console"
  | "facebook"
  | "instagram"
  | "tiktok"
  | "linkedin"
  | "email";

interface ConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (choice: ConnectChoice) => void;
  busy: boolean;
  canUseSearchConsole: boolean;
}

const choices: Array<{
  id: ConnectChoice;
  title: string;
  hint: string;
  icon: any;
  needsPro?: boolean;
}> = [
  { id: "google_analytics", title: "Connect with Google", hint: "Google Analytics traffic and conversions", icon: Globe },
  { id: "google_search_console", title: "Connect with Google", hint: "Search Console clicks, impressions and rankings", icon: Search, needsPro: true },
  { id: "facebook", title: "Connect with Facebook", hint: "Your Facebook Page and Page insights", icon: Share2 },
  { id: "instagram", title: "Connect with Instagram", hint: "Your Instagram profile and insights", icon: Camera },
  { id: "tiktok", title: "Connect with TikTok", hint: "Your TikTok profile stats", icon: Music2 },
  { id: "linkedin", title: "Connect with LinkedIn", hint: "Your LinkedIn profile for reporting", icon: Briefcase },
  { id: "email", title: "Connect with email", hint: "Sender, Brevo or MailerLite with your API key", icon: Mail },
];

/**
 * One simple chooser for every connection. The user picks how they want to
 * sign in, then the app opens that provider sign in. No forms here.
 */
export function ConnectDialog({
  open,
  onOpenChange,
  onChoose,
  busy,
  canUseSearchConsole,
}: ConnectDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>How do you want to connect?</DialogTitle>
          <DialogDescription>
            Pick one. You will sign in with that service, then come straight back here. Nothing to
            fill in on this screen.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {choices.map((choice) => {
            const locked = choice.needsPro && !canUseSearchConsole;
            return (
              <button
                key={choice.id}
                type="button"
                disabled={busy || locked}
                onClick={() => onChoose(choice.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-border px-4 py-3 text-left transition-colors hover:border-orange-500/50 hover:bg-accent disabled:opacity-50"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600">
                  <choice.icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {choice.title}
                    {choice.id === "google_search_console" ? " (Search Console)" : ""}
                    {choice.id === "google_analytics" ? " (Analytics)" : ""}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{choice.hint}</span>
                </span>
                {locked && (
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-orange-600">
                    Business Pro
                  </span>
                )}
                {busy && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
              </button>
            );
          })}
        </div>

        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
          Sign in happens on the provider site. Ahbee AI only receives permission to read the
          reports you connect, and tokens stay encrypted on the server.
        </p>

        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="w-full">
          Not now
        </Button>
      </DialogContent>
    </Dialog>
  );
}
