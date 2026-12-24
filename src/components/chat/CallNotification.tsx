"use client";

import { useEffect } from "react";
import { Phone, PhoneIncoming, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type CallNotificationProps = {
  call: {
    id: string;
    channelId: string | null;
    channelName: string | null;
    callerName: string;
    callerId: string;
    startedAt: string;
  };
  onAccept: () => void;
  onReject: () => void;
  onIgnore: () => void;
};

export function CallNotification({ call, onAccept, onReject, onIgnore }: CallNotificationProps) {
  useEffect(() => {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("Incoming voice call", {
        body: `${call.callerName}${call.channelName ? ` · #${call.channelName}` : ""} is calling`,
        icon: "/favicon.ico",
      });
    }
    if (!navigator.vibrate) return;
    const vibrate = () => navigator.vibrate([350, 180, 350, 900]);
    vibrate();
    const interval = window.setInterval(vibrate, 2200);
    return () => {
      window.clearInterval(interval);
      navigator.vibrate(0);
    };
  }, [call.callerName, call.channelName]);

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-sm" onClick={onIgnore}>
      <div role="dialog" aria-modal="true" aria-labelledby="incoming-call-title" className="w-full max-w-sm rounded-3xl border border-orange-200 bg-background p-6 text-center shadow-2xl animate-in fade-in zoom-in duration-200 sm:p-8" onClick={(event) => event.stopPropagation()}>
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-orange-500/10 text-orange-600 ring-8 ring-orange-500/5">
          <PhoneIncoming className="h-9 w-9 animate-pulse" />
        </div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">Incoming call</p>
        <h2 id="incoming-call-title" className="mb-2 text-2xl font-bold text-foreground">{call.callerName}</h2>
        <p className="mb-7 text-muted-foreground">{call.channelName ? `Calling in #${call.channelName}` : "Voice call"}</p>
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" variant="outline" onClick={onReject} className="h-12 rounded-full border-destructive/30 text-destructive hover:bg-destructive/10">
            <X className="mr-2 h-4 w-4" /> Decline
          </Button>
          <Button size="lg" onClick={onAccept} className="h-12 rounded-full bg-green-600 text-white hover:bg-green-700">
            <Phone className="mr-2 h-4 w-4" /> Answer
          </Button>
        </div>
        <button type="button" className="mt-5 text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={onIgnore}>Dismiss as missed</button>
      </div>
    </div>
  );
}
