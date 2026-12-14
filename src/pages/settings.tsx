"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { startPaddleCheckout, cancelPaddleSubscription, type PlanKey } from "@/lib/paddle";
import { startPaystackCheckout, cancelPaystackSubscription } from "@/lib/paystack";
import { PLAN_FEATURES, PLAN_LABELS, PLAN_PRICES_NGN, normalizePlan } from "@/lib/plans";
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
  Plug,
  Loader2,
  AlertTriangle,
  CheckCircle2,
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

type IntegrationRow = {
  id: string;
  provider: string;
  status: string;
  connected_at: string | null;
  property_name: string | null;
  google_email: string | null;
  updated_at: string | null;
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

const PROVIDER_LABELS: Record<string, string> = {
  google_search_console: "Google Search Console",
  google_analytics: "Google Analytics",
  meta_facebook: "Meta & Facebook",
  instagram: "Instagram",
  email_provider: "Email Marketing Provider",
};

function providerLabel(provider: string) {
  return PROVIDER_LABELS[provider] || provider.replace(/_/g, " ");
}

function formatMoney(cents: number | null, currency: string | null) {
  if (cents == null) return "—";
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
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<Notifications>(DEFAULT_NOTIFICATIONS);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [privacy, setPrivacy] = useState<Privacy>(DEFAULT_PRIVACY);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const [subscription, setSubscription] = useState<Subscription>(null);
  const [billingHistory, setBillingHistory] = useState<BillingRow[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<PlanKey | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);

    const [settingsRes, subRes, billingRes, integrationsRes] = await Promise.all([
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
      supabase
        .from("integrations")
        .select("id, provider, status, connected_at, property_name, google_email, updated_at")
        .eq("user_id", user.id)
        .order("provider", { ascending: true }),
    ]);

    const firstError = settingsRes.error || subRes.error || billingRes.error || integrationsRes.error;
    if (firstError) {
      setLoadError(`Some settings could not be loaded: ${firstError.message}`);
    }

    if (settingsRes.data) {
      setNotifications({ ...DEFAULT_NOTIFICATIONS, ...(settingsRes.data.notifications || {}) });
      setPreferences({ ...DEFAULT_PREFERENCES, ...(settingsRes.data.preferences || {}) });
      setPrivacy({ ...DEFAULT_PRIVACY, ...(settingsRes.data.privacy || {}) });
    }
    setSubscription((subRes.data as Subscription) || null);
    setBillingHistory((billingRes.data as BillingRow[]) || []);
    setIntegrations((integrationsRes.data as IntegrationRow[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const handleDisconnect = async (row: IntegrationRow) => {
    if (
      !window.confirm(
        `Disconnect ${providerLabel(row.provider)}? Ahbee AI will lose access to that account.`
      )
    ) {
      return;
    }
    setDisconnecting(row.id);
    const { error } = await supabase
      .from("integrations")
      .delete()
      .eq("id", row.id)
      .eq("user_id", user!.id);
    setDisconnecting(null);
    if (error) {
      toast({
        title: "Could not disconnect",
        description: error.message,
        variant: "destructive",
      });
      return;
    }
    toast({ title: `${providerLabel(row.provider)} disconnected` });
    void load();
  };

  const handleCheckout = async (plan: PlanKey) => {
    setCheckoutPlan(plan);
    try {
      const url = await startPaddleCheckout(plan);
      window.location.href = url;
    } catch (err: any) {
      toast({
        title: "Checkout could not start",
        description: err?.message || "Please try again in a moment.",
        variant: "destructive",
      });
      setCheckoutPlan(null);
    }
  };

  const handlePaystackCheckout = async (plan: PlanKey) => {
    setCheckoutPlan(plan);
    try {
      const url = await startPaystackCheckout(plan);
      window.location.href = url;
    } catch (err: any) {
      toast({
        title: "Checkout could not start",
        description: err?.message || "Please try again in a moment.",
        variant: "destructive",
      });
      setCheckoutPlan(null);
    }
  };

  const handleCancelSubscription = async () => {
    if (
      !window.confirm(
        "Cancel your subscription? You will keep access until the end of the current billing period, then move to the Free plan."
      )
    ) {
      return;
    }
    setCancelling(true);
    try {
      await cancelPaddleSubscription();
      toast({
        title: "Subscription cancellation scheduled",
        description:
          "Your plan stays active until the end of the current period. Paddle will confirm by email.",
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
  const isPaddle = subscription?.provider === "paddle";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-muted-foreground">
          Subscription, billing, preferences, security and integrations
        </p>
      </div>

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p className="text-destructive">{loadError}</p>
        </div>
      )}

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
                      via {subscription.provider}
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
                    Upgrade to Growth ($10/month) or Business Pro ($15/month) with secure
                    Paddle or Paystack checkout. Your plan activates only after payment
                    is confirmed — nothing is charged until you complete checkout.
                  </p>
                </div>
              ) : isPaddle ? (
                <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
                  <p>
                    Your subscription is managed by {subscription?.provider}. Plan changes
                    take effect after the provider confirms them, and invoices appear in
                    your billing history below. Payment-method updates are handled
                    securely by the provider during checkout.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
                  <p>
                    Manage your payment method, invoices and subscription through your
                    payment provider&apos;s billing portal. Plan changes take effect after
                    the provider confirms them.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {effectivePlan !== "growth" && (
                  <Button
                    onClick={() => handleCheckout("growth")}
                    disabled={checkoutPlan !== null}
                  >
                    {checkoutPlan === "growth" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    {effectivePlan === "business_pro"
                      ? "Downgrade to Growth — $10/mo"
                      : "Upgrade to Growth — $10/mo"}
                  </Button>
                )}
                {effectivePlan !== "business_pro" && (
                  <Button
                    variant="outline"
                    onClick={() => handleCheckout("business_pro")}
                    disabled={checkoutPlan !== null}
                  >
                    {checkoutPlan === "business_pro" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    {effectivePlan === "growth"
                      ? "Upgrade to Business Pro — $15/mo"
                      : "Upgrade to Business Pro — $15/mo"}
                  </Button>
                )}
                <Button variant="outline" asChild>
                  <Link to="/pricing">Compare plans</Link>
                </Button>
                {effectivePlan !== "growth" && (
                  <Button
                    className="w-full mt-2"
                    disabled={checkoutPlan !== null}
                    onClick={() => handlePaystackCheckout("growth")}
                  >
                    {checkoutPlan === "growth" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    {effectivePlan === "business_pro"
                      ? `Paystack: Downgrade to Growth — ${PLAN_PRICES_NGN.growth}/mo`
                      : `Paystack: Upgrade to Growth — ${PLAN_PRICES_NGN.growth}/mo`}
                  </Button>
                )}
                {effectivePlan !== "business_pro" && (
                  <Button
                    className="w-full mt-2"
                    variant="outline"
                    disabled={checkoutPlan !== null}
                    onClick={() => handlePaystackCheckout("business_pro")}
                  >
                    {checkoutPlan === "business_pro" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    {effectivePlan === "growth"
                      ? `Paystack: Upgrade to Business Pro — ${PLAN_PRICES_NGN.business_pro}/mo`
                      : `Paystack: Upgrade to Business Pro — ${PLAN_PRICES_NGN.business_pro}/mo`}
                  </Button>
                )}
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
                Checkout is handled securely by Paddle or Paystack. Upgrades and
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
                Password and email changes are handled on your{" "}
                <Link to="/profile" className="text-orange-600 hover:underline">
                  Profile page
                </Link>{" "}
                via Supabase Auth.
              </p>
            </CardContent>
          </Card>

          {/* ---------- Integrations ---------- */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plug className="h-5 w-5 text-orange-500" /> Integrations
              </CardTitle>
              <CardDescription>
                Connected marketing accounts, their status and permissions. Manage the
                full catalogue on the{" "}
                <Link to="/integrations" className="text-orange-600 hover:underline">
                  Integrations page
                </Link>
                .
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {integrations.length === 0 ? (
                <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                  No marketing accounts connected yet. Visit{" "}
                  <Link to="/integrations" className="text-orange-600 hover:underline">
                    Integrations
                  </Link>{" "}
                  to connect Google Search Console and other tools.
                </p>
              ) : (
                integrations.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{providerLabel(row.provider)}</p>
                        {row.status === "connected" ? (
                          <Badge>
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Connected
                          </Badge>
                        ) : row.status === "error" ? (
                          <Badge variant="destructive">Connection error</Badge>
                        ) : (
                          <Badge variant="outline">Pending setup</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {row.property_name
                          ? `Property: ${row.property_name}`
                          : row.google_email || "Read-only access"}
                        {row.connected_at
                          ? ` · since ${formatDate(row.connected_at)}`
                          : ""}
                      </p>
                    </div>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDisconnect(row)}
                      disabled={disconnecting === row.id}
                    >
                      {disconnecting === row.id && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      Disconnect
                    </Button>
                  </div>
                ))
              )}
              <p className="text-xs text-muted-foreground">
                Permissions are granted during each provider&apos;s OAuth sign-in (for
                example, Google Search Console is read-only). Disconnecting revokes
                Ahbee AI&apos;s stored access for that account.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
