"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";
import { Bell, Phone, MessageCircle, CheckCircle2, Play } from "lucide-react";
import { previewRingtone } from "@/lib/ringtone";
import { showBrowserNotification } from "@/lib/browser-notifications";

type ChatNotificationPrefs = {
  notifications_enabled: boolean;
  channel_messages: boolean;
  direct_messages: boolean;
  incoming_voice_calls: boolean;
  missed_calls: boolean;
  browser_notifications: boolean;
  call_sounds_enabled: boolean;
  call_ringtone: string;
};

const DEFAULT_PREFS: ChatNotificationPrefs = {
  notifications_enabled: true,
  channel_messages: true,
  direct_messages: true,
  incoming_voice_calls: true,
  missed_calls: true,
  browser_notifications: false,
  call_sounds_enabled: true,
  call_ringtone: "classic",
};

export function NotificationSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [prefs, setPrefs] = useState<ChatNotificationPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<"granted" | "denied" | "default" | "unsupported">("default");

  const loadPrefs = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from("user_settings")
        .select("notifications")
        .eq("user_id", user.id)
        .maybeSingle();

      const stored = (data?.notifications as Record<string, unknown> | null) || {};
      setPrefs({
        ...DEFAULT_PREFS,
        ...stored,
        call_sounds_enabled: typeof stored.call_sounds_enabled === "boolean" ? stored.call_sounds_enabled : DEFAULT_PREFS.call_sounds_enabled,
        call_ringtone: ["classic", "gentle", "bright"].includes(String(stored.call_ringtone)) ? String(stored.call_ringtone) : DEFAULT_PREFS.call_ringtone,
      } as ChatNotificationPrefs);
    } catch {
      // Use defaults
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadPrefs();

    // Check browser notification permission
    if (typeof Notification !== "undefined") {
      setBrowserPermission(Notification.permission);
    }
  }, [loadPrefs]);

  const savePrefs = useCallback(async (nextPrefs: ChatNotificationPrefs) => {
    if (!user?.id) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("user_settings")
        .upsert(
          {
            user_id: user.id,
            notifications: nextPrefs,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
      if (error) throw error;
      toast({ title: "Notification preferences saved" });
    } catch (err: any) {
      toast({
        title: "Could not save preferences",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }, [user?.id, toast]);

  const updatePrefs = (patch: Partial<ChatNotificationPrefs>) => {
    const nextPrefs = { ...prefs, ...patch };
    setPrefs(nextPrefs);
    void savePrefs(nextPrefs);
  };

  const togglePref = (key: keyof ChatNotificationPrefs, value: boolean) => {
    updatePrefs({ [key]: value });
  };

  const previewSelectedRingtone = async () => {
    try {
      await previewRingtone(prefs.call_ringtone);
    } catch {
      toast({ title: "Could not play ringtone", description: "Tap Preview again to allow audio playback in this browser.", variant: "destructive" });
    }
  };

  const requestBrowserPermission = async () => {
    if (typeof Notification === "undefined") {
      toast({
        title: "Not supported",
        description: "Your browser does not support notifications.",
        variant: "destructive",
      });
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      if (permission === "granted") {
        togglePref("browser_notifications", true);
      } else {
        togglePref("browser_notifications", false);
        toast({
          title: "Notifications blocked",
          description: "You can enable them in your browser settings.",
          variant: "destructive",
        });
      }
    } catch {
      setBrowserPermission("unsupported");
      togglePref("browser_notifications", false);
      toast({ title: "Notifications unavailable", description: "This browser could not request notification permission.", variant: "destructive" });
    }
  };

  const showTestNotification = async () => {
    const shown = await showBrowserNotification("Ahbee AI", {
      body: "This is a test notification.",
      icon: "/favicon.ico",
    });
    if (!shown) toast({ title: "Notification unavailable", description: "Check browser permission and service worker availability." });
  };

  if (loading) {
    return (
      <div className="p-4 flex flex-col items-center justify-center h-48 space-y-2">
        <div className="h-4 w-12 rounded-full bg-muted animate-pulse" />
        <div className="h-4 w-24 rounded-full bg-muted animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-orange-500" /> Chat Notifications
          </CardTitle>
          <CardDescription>
            Control how you receive notifications for chat activity.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label>Enable notifications</Label>
              <p className="text-xs text-muted-foreground">
                Master toggle for all chat notifications
              </p>
            </div>
            <Switch
              checked={prefs.notifications_enabled}
              disabled={saving}
              onCheckedChange={(v) => togglePref("notifications_enabled", v)}
            />
          </div>

          {!prefs.notifications_enabled && (
            <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
              All chat notifications are currently disabled. Enable the master toggle above to receive notifications.
            </div>
          )}

          {prefs.notifications_enabled && (
            <>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div>
                    <Label>Channel messages</Label>
                    <p className="text-xs text-muted-foreground">New messages in channels you belong to</p>
                  </div>
                </div>
                <Switch
                  checked={prefs.channel_messages}
                  disabled={saving || !prefs.notifications_enabled}
                  onCheckedChange={(v) => togglePref("channel_messages", v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-blue-500 shrink-0" />
                  <div>
                    <Label>Direct messages</Label>
                    <p className="text-xs text-muted-foreground">New direct messages from other members</p>
                  </div>
                </div>
                <Switch
                  checked={prefs.direct_messages}
                  disabled={saving || !prefs.notifications_enabled}
                  onCheckedChange={(v) => togglePref("direct_messages", v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-orange-500 shrink-0" />
                  <div>
                    <Label>Incoming voice calls</Label>
                    <p className="text-xs text-muted-foreground">When an administrator starts a voice call</p>
                  </div>
                </div>
                <Switch
                  checked={prefs.incoming_voice_calls}
                  disabled={saving || !prefs.notifications_enabled}
                  onCheckedChange={(v) => togglePref("incoming_voice_calls", v)}
                />
              </div>

              <div className="space-y-3 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Call sounds</Label>
                    <p className="text-xs text-muted-foreground">Mute or enable incoming-call audio</p>
                  </div>
                  <Switch checked={prefs.call_sounds_enabled} disabled={saving} onCheckedChange={(value) => togglePref("call_sounds_enabled", value)} />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Ringtone</Label>
                    <p className="text-xs text-muted-foreground">Choose your incoming-call tone</p>
                  </div>
                  <Select value={prefs.call_ringtone} disabled={saving || !prefs.call_sounds_enabled} onValueChange={(value) => updatePrefs({ call_ringtone: value })}>
                    <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="classic">Classic ring</SelectItem>
                      <SelectItem value="gentle">Gentle ring</SelectItem>
                      <SelectItem value="bright">Bright ring</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="button" size="sm" variant="outline" disabled={!prefs.call_sounds_enabled} onClick={() => void previewSelectedRingtone()}>
                    <Play className="mr-1 h-3.5 w-3.5" /> Preview
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Preview uses an original ringtone generated locally by your browser. Tap Preview once to enable audio on browsers that require a user gesture.</p>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-destructive shrink-0" />
                  <div>
                    <Label>Missed calls</Label>
                    <p className="text-xs text-muted-foreground">Calls you did not answer</p>
                  </div>
                </div>
                <Switch
                  checked={prefs.missed_calls}
                  disabled={saving || !prefs.notifications_enabled}
                  onCheckedChange={(v) => togglePref("missed_calls", v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 pt-4 border-t border-border">
                <div className="flex items-center gap-2">
                  <div className="h-4 w-4 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <span className="text-[10px]">{browserPermission === "granted" ? "✓" : "?"}</span>
                  </div>
                  <div>
                    <Label>Browser notifications</Label>
                    <p className="text-xs text-muted-foreground">
                      Receive notifications even when the tab is not active
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {browserPermission === "granted" && (
                    <Badge variant="default" className="text-xs px-2 py-0.5 h-6">
                      Enabled
                    </Badge>
                  )}
                  {browserPermission === "denied" && (
                    <Badge variant="destructive" className="text-xs px-2 py-0.5 h-6">
                      Blocked
                    </Badge>
                  )}
                  {browserPermission === "default" && (
                    <Button
                      size="sm"
                      onClick={requestBrowserPermission}
                      disabled={saving}
                    >
                      Enable
                    </Button>
                  )}
                  {browserPermission === "unsupported" && (
                    <Badge variant="secondary" className="text-xs px-2 py-0.5 h-6">
                      Not supported
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-border">
                <div>
                  <p className="text-xs text-muted-foreground">Test notification</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={showTestNotification}
                  disabled={browserPermission !== "granted" || saving}
                >
                  <CheckCircle2 className="h-3 w-3 mr-1" /> Send test
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="rounded-lg border border-border p-4 text-xs text-muted-foreground space-y-1">
        <p className="font-medium">How notifications work:</p>
        <ul className="list-disc list-inside space-y-1">
          <li>In-app notifications appear in the Notifications tab.</li>
          <li>Browser notifications require your permission and work on supported browsers.</li>
          <li>Voice call notifications are sent to all members of the channel being called.</li>
          <li>Missed calls are recorded in the Calls section even after the call ends.</li>
        </ul>
      </div>
    </div>
  );
}
