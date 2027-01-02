"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useTheme } from "next-themes";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import {
  cancelPaystackSubscription,
  startPaystackCheckout,
  type PlanKey,
} from "@/lib/paystack";
import { PLAN_FEATURES, PLAN_LABELS, PLAN_PRICES, normalizePlan } from "@/lib/plans";
import { useToast } from "@/components/ui/use-toast";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CreditCard,
  Bell,
  SlidersHorizontal,
  ShieldCheck,
  Loader2,
  ExternalLink,
  ReceiptText,
  CalendarClock,
  KeyRound,
  LogOut,
} from "lucide-react";

type Notifications = {
  email_notifications: boolean;
  product_updates: boolean;
  weekly_summary: boolean;
  security_alerts: boolean;
};

type Preferences = {
  compact_mode: boolean;
  dashboard_chart_range: string;
};

type Privacy = {
  profile_visibility: string;
  share_usage_data: boolean;
};

type Subscription = {
  plan: string;
  status: string;
  provider: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
} | null;

type BillingRow = {
  id: string;
  amount_cents: number | null;
  currency: string | null;
  status: string | null;
  description: string | null;
  invoice_url: string | null;
  issued_at: string | null;
  created_at: string;
};

const DEFAULT_NOTIFICATIONS: Notifications = {
  email_notifications: true,
  product_updates: true,
  weekly_summary: false,
  security_alerts: true,
};

const DEFAULT_PREFERENCES: Preferences = {
  compact_mode: false,
  dashboard_chart_range: "14d",
};

const DEFAULT_PRIVACY: Privacy = {
  profile_visibility: "private",
  share_usage_data: false,
};

function formatMoney(cents: number | null, currency: string | null) {
  if (cents == null) return "N/A";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: (currency || "usd").toUpperCase(),
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}

function formatDate(value: string | null) {
  if (!value) return "N/A";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "N/A"
    : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();

  const [loading, setLoading] = useState(true);

  const [notifications, setNotifications] = useState<Notifications>(DEFAULT_NOTIFICATIONS);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [privacy, setPrivacy] = useState<Privacy>(DEFAULT_PRIVACY);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const [subscription, setSubscription] = useState<Subscription>(null);
  const [billingHistory, setBillingHistory] = useState<BillingRow[]>([]);
  const [checkoutPlan, setCheckoutPlan] = useState<PlanKey | null>(null);
  const checkoutLockRef = useRef(false);
  const checkoutPopupRef = useRef<Window | null>(null);
  const checkoutMonitorRef = useRef<number | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const [settingsRes, subRes, billingRes] = await Promise.all([
      supabase
        .from("user_settings")
        .select("notifications, preferences, privacy")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("subscriptions")
        .select("plan, status, provider, current_period_end, cancel_at_period_end")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("billing_history")
        .select("id, amount_cents, currency, status, description, invoice_url, issued_at, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    if (settingsRes.data) {
      setNotifications({ ...DEFAULT_NOTIFICATIONS, ...(settingsRes.data.notifications || {}) });
      setPreferences({ ...DEFAULT_PREFERENCES, ...(settingsRes.data.preferences || {}) });
      setPrivacy({ ...DEFAULT_PRIVACY, ...(settingsRes.data.privacy || {}) });
    }
    setSubscription((subRes.data as Subscription) || null);
    setBillingHistory((billingRes.data as BillingRow[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const restoreCheckoutState = () => {
      if (checkoutPopupRef.current) return;
      checkoutLockRef.current = false;
      setCheckoutPlan(null);
    };
    window.addEventListener("pageshow", restoreCheckoutState);
    return () => {
      window.removeEventListener("pageshow", restoreCheckoutState);
      if (checkoutMonitorRef.current !== null) window.clearInterval(checkoutMonitorRef.current);
      checkoutPopupRef.current?.close();
    };
  }, []);

  // Saves are queued so rapid toggles cannot race: each upsert waits for the
  // previous one, and the last queued snapshot always wins.
  const saveSettings = (
    next: { notifications: Notifications; preferences: Preferences; privacy: Privacy },
    successMessage: string
  ) => {
    if (!user) return;
    setSavingPrefs(true);
    saveQueueRef.current = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const { error } = await supabase.from("user_settings").upsert(
          {
            user_id: user.id,
            notifications: next.notifications,
            preferences: next.preferences,
            privacy: next.privacy,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
        if (error) {
          toast({
            title: "Could not save settings",
            description: error.message,
            variant: "destructive",
          });
          return;
        }
        toast({ title: successMessage });
      })
      .finally(() => {
        setSavingPrefs(false);
      });
  };

  const toggleNotification = (key: keyof Notifications, value: boolean) => {
    const next = { ...notifications, [key]: value };
    setNotifications(next);
    saveSettings({ notifications: next, preferences, privacy }, "Notification preferences saved");
  };

  const togglePreference = (key: keyof Preferences, value: boolean | string) => {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    saveSettings({ notifications, preferences: next, privacy }, "Account preferences saved");
  };

  const togglePrivacy = (key: keyof Privacy, value: boolean | string) => {
    const next = { ...privacy, [key]: value };
    setPrivacy(next);
    saveSettings({ notifications, preferences, privacy: next }, "Privacy settings saved");
  };

  const handlePaystackCheckout = async (plan: PlanKey) => {
    if (checkoutLockRef.current) return;
    checkoutLockRef.current = true;
    setCheckoutPlan(plan);
    const popup = window.open("about:blank", "_blank", "popup,width=520,height=760");
    checkoutPopupRef.current = popup;
    try {
      const authorizationUrl = await startPaystackCheckout(plan);
      if (!popup) {
        window.location.assign(authorizationUrl);
        return;
      }
      popup.location.href = authorizationUrl;
      checkoutMonitorRef.current = window.setInterval(() => {
        if (popup.closed) {
          if (checkoutMonitorRef.current !== null) window.clearInterval(checkoutMonitorRef.current);
          checkoutMonitorRef.current = null;
          checkoutPopupRef.current = null;
          checkoutLockRef.current = false;
          setCheckoutPlan(null);
          void load();
          return;
        }
        try {
          const callbackUrl = new URL(popup.location.href);
          if (callbackUrl.origin !== window.location.origin || callbackUrl.pathname !== "/pricing") return;
          const result = callbackUrl.searchParams.get("checkout");
          if (result !== "success" && result !== "failed") return;
          if (checkoutMonitorRef.current !== null) window.clearInterval(checkoutMonitorRef.current);
          checkoutMonitorRef.current = null;
          checkoutPopupRef.current = null;
          popup.close();
          checkoutLockRef.current = false;
          setCheckoutPlan(null);
          if (result === "success") void load();
        } catch {
          return;
        }
      }, 500);
    } catch (error) {
      if (popup && !popup.closed) popup.close();
      checkoutPopupRef.current = null;
      checkoutLockRef.current = false;
      setCheckoutPlan(null);
      toast({
        title: "Could not start Paystack checkout",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };


  const handleCancelPaystackSubscription = async () => {
    if (
      !window.confirm(
        "Cancel your subscription? You will keep access until the end of the current billing period, then move to the Free plan."
      )
    ) {
      return;
    }
    setCancelling(true);
    try {
      await cancelPaystackSubscription();
      toast({
        title: "Subscription cancellation scheduled",
        description: "Your plan stays active until the end of the current period.",
      });
      void load();
    } catch (err: any) {
      toast({
        title: "Could not cancel subscription",
        description: err?.message || "Please try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setCancelling(false);
    }
  };

  if (!user) return null;

  const effectivePlan = normalizePlan(subscription?.plan);
  const planLabel = PLAN_LABELS[effectivePlan];
  const isPaidPlan = effectivePlan !== "free";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-muted-foreground">
          Subscription, billing, preferences and security
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          {/* ---------- Subscription & Billing ---------- */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-orange-500" /> Subscription &amp; billing
              </CardTitle>
              <CardDescription>
                Your current plan, renewal date and payment management.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-muted/40 p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Current plan
                  </p>
                  <p className="mt-1 text-lg font-semibold">{planLabel}</p>
                  {subscription?.provider && (
                    <p className="text-xs text-muted-foreground">
                      via {subscription.provider === "paystack" ? "Paystack" : "payment provider"}
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Status
                  </p>
                  <div className="mt-1.5">
                    <Badge variant={subscription?.status === "active" ? "default" : "secondary"}>
                      {subscription?.status || "No active subscription"}
                    </Badge>
                  </div>
                  {subscription?.cancel_at_period_end && (
                    <p className="mt-1 text-xs text-amber-600">
                      Cancels at end of current period
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-4">
                  <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <CalendarClock className="h-3.5 w-3.5" /> Renews / ends
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {formatDate(subscription?.current_period_end || null)}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
                <p className="font-medium">Your {planLabel} plan includes</p>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {effectivePlan !== "free" && <li>✓ Everything in Free</li>}
                  {PLAN_FEATURES[effectivePlan].map((f) => (
                    <li key={f}>✓ {f}</li>
                  ))}
                </ul>
              </div>

              {!isPaidPlan ? (
                <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">You are on the Free plan</p>
                  <p className="mt-1">
                    Upgrade to Growth ($5/month) or Business Pro ($10/month) with secure
                    Paystack checkout. Your plan activates only after payment
                    is confirmed. Nothing is charged until you complete checkout.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
                  <p>
                    Manage your payment method, invoices and subscription through Paystack.
                    Plan changes take effect after payment is confirmed.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {effectivePlan !== "growth" && (
                  <Button
                    onClick={() => handlePaystackCheckout("growth")}
                    disabled={checkoutPlan !== null}
                  >
                    {checkoutPlan === "growth" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    {effectivePlan === "business_pro"
                      ? `Downgrade to Growth (${PLAN_PRICES.growth}/mo)`
                      : `Upgrade to Growth (${PLAN_PRICES.growth}/mo)`}
                  </Button>
                )}
                {effectivePlan !== "business_pro" && (
                  <Button
                    variant="outline"
                    onClick={() => handlePaystackCheckout("business_pro")}
                    disabled={checkoutPlan !== null}
                  >
                    {checkoutPlan === "business_pro" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    {effectivePlan === "growth"
                      ? `Upgrade to Business Pro (${PLAN_PRICES.business_pro}/mo)`
                      : `Upgrade to Business Pro (${PLAN_PRICES.business_pro}/mo)`}
                  </Button>
                )}
                <Button variant="outline" asChild>
                  <Link to="/pricing">Compare plans</Link>
                </Button>
                <Button
                  variant="destructive"
                  disabled={
                    subscription?.provider !== "paystack" ||
                    !isPaidPlan ||
                    cancelling ||
                    subscription?.cancel_at_period_end
                  }
                  onClick={handleCancelPaystackSubscription}
                  title={
                    !isPaidPlan
                      ? "You are on the free plan"
                      : subscription?.provider !== "paystack"
                        ? "No active Paystack subscription to cancel"
                        : subscription?.cancel_at_period_end
                          ? "Already scheduled to cancel at period end"
                          : undefined
                  }
                >
                  {cancelling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {subscription?.cancel_at_period_end
                    ? "Cancellation scheduled"
                    : "Cancel Paystack subscription"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Checkout is handled securely by Paystack. Upgrades and
                downgrades start a new checkout for the selected plan; your previous
                subscription is replaced once the provider confirms the new payment.
              </p>

              <div>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <ReceiptText className="h-4 w-4 text-orange-500" /> Billing history &amp; invoices
                </h3>
                {billingHistory.length === 0 ? (
                  <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                    No invoices yet. Invoices from your payment provider will appear here.
                  </p>
                ) : (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {billingHistory.map((row) => (
                      <div
                        key={row.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <div>
                          <p className="font-medium">
                            {row.description || "Subscription payment"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(row.issued_at || row.created_at)}
                            {row.status ? ` · ${row.status}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold">
                            {formatMoney(row.amount_cents, row.currency)}
                          </span>
                          {row.invoice_url && (
                            <a
                              href={row.invoice_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-500"
                            >
                              Invoice <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ---------- Application settings ---------- */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-orange-500" /> Notifications
              </CardTitle>
              <CardDescription>Choose which emails Ahbee AI sends you.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(
                [
                  {
                    key: "email_notifications" as const,
                    title: "Email notifications",
                    desc: "General account and activity emails",
                  },
                  {
                    key: "product_updates" as const,
                    title: "Product updates",
                    desc: "New features and improvements",
                  },
                  {
                    key: "weekly_summary" as const,
                    title: "Weekly summary",
                    desc: "A weekly digest of your marketing activity",
                  },
                  {
                    key: "security_alerts" as const,
                    title: "Security alerts",
                    desc: "Sign-in and password-change alerts (recommended)",
                  },
                ]
              ).map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor={`notif-${item.key}`}>{item.title}</Label>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    id={`notif-${item.key}`}
                    checked={notifications[item.key]}
                    disabled={savingPrefs}
                    onCheckedChange={(v) => toggleNotification(item.key, v)}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <SlidersHorizontal className="h-5 w-5 text-orange-500" /> Account preferences
              </CardTitle>
              <CardDescription>How Ahbee AI behaves for your account.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label htmlFor="appearance-theme">Appearance</Label>
                  <p className="text-xs text-muted-foreground">Choose light, dark or follow your device setting.</p>
                </div>
                <Select value={theme || "system"} onValueChange={setTheme}>
                  <SelectTrigger id="appearance-theme" className="w-full sm:w-48"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="system">System</SelectItem><SelectItem value="light">Light</SelectItem><SelectItem value="dark">Dark</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="compact-mode">Compact mode</Label>
                  <p className="text-xs text-muted-foreground">
                    Denser spacing in lists and tables
                  </p>
                </div>
                <Switch
                  id="compact-mode"
                  checked={preferences.compact_mode}
                  disabled={savingPrefs}
                  onCheckedChange={(v) => togglePreference("compact_mode", v)}
                />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label htmlFor="chart-range">Default dashboard range</Label>
                  <p className="text-xs text-muted-foreground">
                    Time window shown on your dashboard chart
                  </p>
                </div>
                <Select
                  value={preferences.dashboard_chart_range}
                  onValueChange={(v) => togglePreference("dashboard_chart_range", v)}
                  disabled={savingPrefs}
                >
                  <SelectTrigger id="chart-range" className="w-full sm:w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7d">Last 7 days</SelectItem>
                    <SelectItem value="14d">Last 14 days</SelectItem>
                    <SelectItem value="30d">Last 30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-orange-500" /> Privacy &amp; security
              </CardTitle>
              <CardDescription>
                Privacy choices and quick links to your security settings.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label htmlFor="visibility">Profile visibility</Label>
                  <p className="text-xs text-muted-foreground">
                    Who can see your profile information
                  </p>
                </div>
                <Select
                  value={privacy.profile_visibility}
                  onValueChange={(v) => togglePrivacy("profile_visibility", v)}
                  disabled={savingPrefs}
                >
                  <SelectTrigger id="visibility" className="w-full sm:w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="private">Private (only me)</SelectItem>
                    <SelectItem value="agency">My agency team</SelectItem>
                    <SelectItem value="public">Public</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="usage-data">Share anonymous usage data</Label>
                  <p className="text-xs text-muted-foreground">
                    Helps improve Ahbee AI. Never includes your content.
                  </p>
                </div>
                <Switch
                  id="usage-data"
                  checked={privacy.share_usage_data}
                  disabled={savingPrefs}
                  onCheckedChange={(v) => togglePrivacy("share_usage_data", v)}
                />
              </div>
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Button variant="outline" asChild>
                  <Link to="/profile">
                    <KeyRound className="mr-2 h-4 w-4" /> Change password
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/profile">
                    <LogOut className="mr-2 h-4 w-4" /> Account &amp; sign-in email
                  </Link>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                You can update your password and email address from your{" "}
                <Link to="/profile" className="text-orange-600 hover:underline">
                  Ahbee AI profile
                </Link>.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
