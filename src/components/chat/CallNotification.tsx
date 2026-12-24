"use client";

import { useEffect } from "react";
import { Phone, PhoneIncoming, X, CheckCircle2, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";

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
  }, [call.callerName, call.channelName]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onIgnore}>
      <div className="bg-background rounded-2xl border border-border shadow-2xl p-6 w-full max-w-md text-center animate-in fade-in zoom-in duration-300" onClick={(e) => e.stopPropagation()}>
        <div className="h-16 w-16 rounded-full bg-orange-500/10 flex items-center justify-center text-orange-500 mx-auto mb-4">
          <PhoneIncoming className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-1">Incoming Voice Call</h2>
        <p className="text-muted-foreground mb-6">
          {call.callerName} is calling you
          {call.channelName ? ` from #{call.channelName}` : ""}
        </p>

        <div className="flex items-center justify-center gap-3 mb-6">
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            className="h-10 w-10 p-0"
          >
            <X className="h-4 w-4 text-destructive" />
          </Button>
          <Button
            size="sm"
            onClick={onAccept}
            className="h-10 w-10 p-0 bg-green-500 text-white hover:bg-green-600"
          >
            <Phone className="h-4 w-4" />
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          Ignore to mark as missed call
        </p>
      </div>
    </div>
  );
}
