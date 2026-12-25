"use client";

import { useEffect, useState } from "react";
import { Phone, PhoneIncoming, X, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { startRingtone, stopRingtone } from "@/lib/ringtone";

type CallNotificationProps = {
  call: {
    id: string;
    channelId: string | null;
    conversationId: string | null;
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
  const { user } = useAuth();
  const [ringtone, setRingtone] = useState("classic");
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [settingsReady, setSettingsReady] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  useEffect(() => {
    console.info("[CallNotification] Popup rendered", { scope: call.conversationId ? "dm" : "channel" });
  }, [call.id, call.conversationId]);

  useEffect(() => {
    if (!user?.id) return;
    let mounted = true;
    void supabase.from("user_settings").select("notifications").eq("user_id", user.id).maybeSingle().then(({ data }) => {
      if (!mounted) return;
      const preferences = data?.notifications as Record<string, unknown> | null;
      setRingtone(["classic", "gentle", "bright"].includes(String(preferences?.call_ringtone)) ? String(preferences?.call_ringtone) : "classic");
      setSoundsEnabled(preferences?.notifications_enabled !== false && preferences?.incoming_voice_calls !== false && preferences?.call_sounds_enabled !== false);
      setSettingsReady(true);
    }, () => { if (mounted) setSettingsReady(true); });
    return () => { mounted = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!settingsReady) return;
    if (soundsEnabled) void startRingtone(ringtone).then((started) => {
      setAudioBlocked(!started);
      console.info("[CallNotification] Ringtone playback result", { started });
    });
    else {
      stopRingtone();
      console.info("[CallNotification] Ringtone disabled by user settings");
    }
    if (typeof Notification !== "undefined") {
      console.info("[CallNotification] Browser notification permission", { permission: Notification.permission });
      if (Notification.permission === "granted") {
        try {
          new Notification("Incoming voice call", {
            body: `${call.callerName} · ${call.conversationId ? "Direct message call" : `Channel call in #${call.channelName}`}`,
            icon: "/favicon.ico",
          });
        } catch {
          console.warn("[CallNotification] Desktop notification could not be created");
        }
      }
    }
    const vibrate = () => navigator.vibrate?.([350, 180, 350, 900]);
    vibrate();
    const interval = window.setInterval(vibrate, 2200);
    return () => {
      window.clearInterval(interval);
      navigator.vibrate?.(0);
      stopRingtone();
    };
  }, [call.id, call.callerName, call.channelName, call.conversationId, ringtone, soundsEnabled, settingsReady]);

  const enableAudio = async () => {
    const started = await startRingtone(ringtone);
    setAudioBlocked(!started);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-sm" onClick={onIgnore}>
      <div role="dialog" aria-modal="true" aria-labelledby="incoming-call-title" className="w-full max-w-sm rounded-3xl border border-orange-200 bg-background p-6 text-center shadow-2xl animate-in fade-in zoom-in duration-200 sm:p-8" onClick={(event) => event.stopPropagation()}>
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-orange-500/10 text-orange-600 ring-8 ring-orange-500/5"><PhoneIncoming className="h-9 w-9 animate-pulse" /></div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">Incoming {call.conversationId ? "DM" : "channel"} call</p>
        <h2 id="incoming-call-title" className="mb-2 text-2xl font-bold text-foreground">{call.callerName}</h2>
        <p className="mb-5 text-muted-foreground">{call.conversationId ? "Direct message voice call" : `Calling in #${call.channelName || "channel"}`}</p>
        {audioBlocked && soundsEnabled && <Button type="button" variant="outline" size="sm" className="mb-5" onClick={() => void enableAudio()}><Volume2 className="mr-2 h-4 w-4" /> Enable ringtone</Button>}
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" variant="outline" onClick={onReject} className="h-12 rounded-full border-destructive/30 text-destructive hover:bg-destructive/10"><X className="mr-2 h-4 w-4" /> Decline</Button>
          <Button size="lg" onClick={onAccept} className="h-12 rounded-full bg-green-600 text-white hover:bg-green-700"><Phone className="mr-2 h-4 w-4" /> Answer</Button>
        </div>
        <button type="button" className="mt-5 text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={onIgnore}>Dismiss as missed</button>
      </div>
    </div>
  );
}
