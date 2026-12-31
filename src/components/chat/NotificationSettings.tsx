"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2, MessageCircle } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";
import { showBrowserNotification } from "@/lib/browser-notifications";

type ChatNotificationPrefs = {
  notifications_enabled: boolean;
  channel_messages: boolean;
  direct_messages: boolean;
  browser_notifications: boolean;
};

const DEFAULT_PREFS: ChatNotificationPrefs = {
  notifications_enabled: true,
  channel_messages: true,
  direct_messages: true,
  browser_notifications: false,
};

export function NotificationSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<"granted" | "denied" | "default" | "unsupported">("default");

  const loadPrefs = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const { data } = await supabase.from("user_settings").select("notifications").eq("user_id", user.id).maybeSingle();
      const stored = (data?.notifications as Partial<ChatNotificationPrefs> | null) || {};
      setPrefs({ ...DEFAULT_PREFS, ...stored });
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadPrefs();
    if (typeof Notification !== "undefined") setBrowserPermission(Notification.permission);
    else setBrowserPermission("unsupported");
  }, [loadPrefs]);

  const savePrefs = useCallback(async (nextPrefs: ChatNotificationPrefs) => {
    if (!user?.id) return;
    setSaving(true);
    try {
      const { data } = await supabase.from("user_settings").select("notifications").eq("user_id", user.id).maybeSingle();
      const existing = (data?.notifications as Record<string, unknown> | null) || {};
      const { error } = await supabase.from("user_settings").upsert({
        user_id: user.id,
        notifications: { ...existing, ...nextPrefs },
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (error) throw error;
      toast({ title: "Notification preferences saved" });
    } catch (error) {
      toast({ title: "Could not save preferences", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }, [toast, user?.id]);

  const updatePrefs = (patch: Partial<ChatNotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    void savePrefs(next);
  };

  const requestBrowserPermission = async () => {
    if (typeof Notification === "undefined") {
      setBrowserPermission("unsupported");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      updatePrefs({ browser_notifications: permission === "granted" });
    } catch {
      setBrowserPermission("unsupported");
      updatePrefs({ browser_notifications: false });
    }
  };

  const showTestNotification = async () => {
    const shown = await showBrowserNotification("Ahbee AI", { body: "This is a test notification.", icon: "/favicon.ico" });
    if (!shown) toast({ title: "Notification unavailable", description: "Check browser permission and service worker availability." });
  };

  if (loading) return <div className="flex h-48 flex-col items-center justify-center gap-2 p-4"><div className="h-4 w-12 animate-pulse rounded-full bg-muted" /><div className="h-4 w-24 animate-pulse rounded-full bg-muted" /></div>;

  return <div className="space-y-4">
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Bell className="size-5 text-orange-500" />Chat Notifications</CardTitle><CardDescription>Control notifications for chat activity.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><Label>Enable notifications</Label><p className="text-xs text-muted-foreground">Master toggle for chat notifications</p></div><Switch className="shrink-0" checked={prefs.notifications_enabled} disabled={saving} onCheckedChange={(value) => updatePrefs({ notifications_enabled: value })} /></div>
        {prefs.notifications_enabled && <>
          {([[
            "channel_messages", "Channel messages", "New messages in channels you belong to", "text-muted-foreground",
          ], ["direct_messages", "Direct messages", "New direct messages from other members", "text-blue-500"]] as const).map(([key, title, description, color]) => <div key={key} className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex min-w-0 items-center gap-2"><MessageCircle className={`size-4 shrink-0 ${color}`} /><div className="min-w-0"><Label>{title}</Label><p className="text-xs text-muted-foreground">{description}</p></div></div><Switch className="shrink-0" checked={prefs[key]} disabled={saving} onCheckedChange={(value) => updatePrefs({ [key]: value })} /></div>)}
          <div className="flex flex-col items-start gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><Label>Browser notifications</Label><p className="text-xs text-muted-foreground">Receive notifications when the tab is inactive</p></div><div className="flex max-w-full flex-wrap items-center gap-2">{browserPermission === "granted" && <Badge className="max-w-full whitespace-normal text-center">Enabled</Badge>}{browserPermission === "denied" && <Badge variant="destructive" className="max-w-full whitespace-normal text-center">Blocked</Badge>}{browserPermission === "unsupported" && <Badge variant="secondary" className="max-w-full whitespace-normal text-center">Not supported</Badge>}{browserPermission === "default" && <Button size="sm" className="min-h-9" onClick={() => void requestBrowserPermission()} disabled={saving}>Enable</Button>}</div></div>
          <div className="flex flex-col items-start gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-muted-foreground">Test notification</p><Button size="sm" className="min-h-9 max-w-full whitespace-normal" variant="outline" onClick={() => void showTestNotification()} disabled={browserPermission !== "granted" || saving}><CheckCircle2 className="mr-1 size-3 shrink-0" />Send test</Button></div>
        </>}
      </CardContent>
    </Card>
  </div>;
}
