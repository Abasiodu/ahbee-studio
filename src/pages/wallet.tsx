import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeCheck, CreditCard, History, LockKeyhole, ShieldCheck, Sparkles, WalletCards } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { WalletAdminPayouts } from "@/components/wallet-admin-payouts";
import { WalletAdminRiskPanels } from "@/components/wallet-admin-risk-panels";
import { WalletManualPayouts } from "@/components/wallet-manual-payouts";
import { AffiliateApplication } from "@/components/affiliate-application";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type WalletStatus = { hasPin: boolean; unlocked: boolean };
type AffiliateApplication = { user: { id: string; name: string; email: string; registeredAt: string; country: string | null }; application: { id: string; status: string; applied_at: string; reviewed_at: string | null; decision_reason: string } | null; status: string; code: string | null; canApply: boolean; eligibleAfter: string | null; reapplyAfterDays: number; commissionRate: number };
type Activity = { id: string; reference: string; kind: string; currency?: string; amount_kobo: number; status: string; description: string; created_at: string };
type Summary = {
  countryName: string | null;
  displayCurrency: "NGN" | "USD";
  wallet: { balance_kobo: number; withdrawable_balance_kobo: number; currency: string };
  currencyBalanceMinor: number;
  referral: { code: string | null; registrations: number; successful: number; earned: number; available: number; transferred: number; pending: number };
  subscription: { plan: string; status: string; provider: string; current_period_end: string | null } | null;
  subscriptionSpendByCurrency: Array<{ currency: string; amountMinor: number }>;
  withdrawal: { withdrawals_enabled: boolean; international_withdrawals_enabled: boolean; minimum_amount_kobo: number; fixed_fee_kobo: number; fee_basis_points: number; payoutCountrySupported: boolean };
};
type AdminData = {
  rewards: Array<{ id: string; payment_reference: string; referrer_user_id: string; amount_kobo: number; commission_basis_points: number; recurring_charge: boolean; status: string; created_at: string }>;
  withdrawals: Array<{ id: string; user_id: string; affiliate_name: string; available_earnings_kobo: number; reference: string; requested_kobo: number; fee_kobo: number; net_kobo: number; bank_name: string; account_name: string; account_last4: string; status: string; transfer_reference: string | null; created_at: string }>;
  openDisputes: Array<{ event_type: string; subject_user_id: string; reference: string; details: { dispute_reference?: string }; created_at: string }>;
  reconciliationCases: Array<{ id: string; user_id: string; payment_reference: string; reversal_reference: string; original_liability_kobo: number; outstanding_kobo: number; status: string; created_at: string }>;
  settings: { withdrawals_enabled: boolean; international_withdrawals_enabled: boolean; minimum_amount_kobo: number; fixed_fee_kobo: number; fee_basis_points: number; commission_basis_points: number; recurring_commissions_enabled: boolean };
  metrics: { pendingRewardsKobo: number; outstandingWithdrawalsKobo: number; withdrawableLiabilityKobo: number };
};
type Tab = "overview" | "activity" | "payouts" | "referrals" | "security" | "admin";

const n = (value: unknown) => Number(value || 0);
const money = (minor: number, currency = "NGN") => new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n(minor) / 100);
const nice = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

async function walletApi<T>(path: string, body?: Record<string, unknown>, method = body ? "POST" : "GET"): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Please sign in again to continue.");
  const response = await fetch(path, { method, credentials: "include", headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.statusMessage || payload.message || "That request could not be completed.");
  return payload as T;
}

export default function WalletPage() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => searchParams.get("tab") === "activity" ? "activity" : "overview");
  const [accessAllowed, setAccessAllowed] = useState<boolean | null>(null);
  const [adminOnly, setAdminOnly] = useState(false);
  const [application, setApplication] = useState<AffiliateApplication | null>(null);
  const [applicationTerms, setApplicationTerms] = useState(false);
  const [applicationBusy, setApplicationBusy] = useState(false);
  const [walletStatus, setWalletStatus] = useState<WalletStatus | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [admin, setAdmin] = useState<AdminData | null>(null);
  const [adminSettings, setAdminSettings] = useState<AdminData["settings"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [pinMode, setPinMode] = useState<"setup" | "verify" | "reset">("verify");
  const [subscriptionPlan, setSubscriptionPlan] = useState<"growth" | "business_pro">("growth");
  const [subscriptionPin, setSubscriptionPin] = useState("");
  const [amount, setAmount] = useState("");
  const [actionPin, setActionPin] = useState("");
  const [referralTransferKey, setReferralTransferKey] = useState<string | null>(() => sessionStorage.getItem("ahbee-wallet-referral-transfer-key"));
  const [securityCurrentPin, setSecurityCurrentPin] = useState("");
  const [securityNewPin, setSecurityNewPin] = useState("");
  const [securityConfirmPin, setSecurityConfirmPin] = useState("");
  const [countrySelection, setCountrySelection] = useState("");
  const [otherCountry, setOtherCountry] = useState("");
  const [savingCountry, setSavingCountry] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [activityType, setActivityType] = useState("all");
  const [dateRange, setDateRange] = useState("all");

  const loadPrivate = useCallback(async () => {
    const [overview, history] = await Promise.all([
      walletApi<Summary>("/api/wallet/summary"),
      walletApi<{ transactions: Activity[] }>("/api/wallet/transactions"),
    ]);
    setSummary(overview);
    setActivity(history.transactions);
  }, []);

  const loadAdmin = useCallback(async () => {
    try {
      const data = await walletApi<AdminData>("/api/wallet/admin/overview");
      setAdmin(data);
      setAdminSettings(data.settings);
    } catch (adminError) {
      if (adminError instanceof Error && !adminError.message.includes("administrator")) throw adminError;
      setAdmin(null);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const access = await walletApi<{ eligible: boolean; administrator: boolean; canAccess: boolean }>("/api/wallet/access");
      setAccessAllowed(access.canAccess);
      setAdminOnly(access.administrator && !access.eligible);
      if (!access.canAccess) return;
      if (access.administrator && !access.eligible) { await loadAdmin(); return; }
      const status = await walletApi<WalletStatus>("/api/wallet/pin/status");
      setWalletStatus(status);
      if (status.hasPin && !status.unlocked) setPinMode("verify");
      if (!status.hasPin) setPinMode("setup");
      if (status.unlocked) { await loadPrivate(); await loadAdmin(); }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not load Affiliate Wallet.";
      if (message.includes("limited to administrator-approved affiliates")) {
        setAccessAllowed(false);
        try { setApplication(await walletApi<AffiliateApplication>("/api/affiliate/application")); setError(""); }
        catch (applicationError) { setError(applicationError instanceof Error ? applicationError.message : message); }
      } else { setAccessAllowed((current) => current === null ? false : current); setError(message); }
    }
    finally { setLoading(false); }
  }, [loadAdmin, loadPrivate]);
  useEffect(() => { void load(); }, [load]);

  const run = async (task: () => Promise<unknown>, success: string, refresh = true) => {
    setBusy(true); setError(""); setNotice("");
    try { await task(); setNotice(success); if (refresh) { if (!adminOnly) await loadPrivate(); await loadAdmin(); } return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "That request could not be completed."); return false; }
    finally { setBusy(false); }
  };

  const submitApplication = async () => {
    setApplicationBusy(true); setError(""); setNotice("");
    try {
      const result = await walletApi<{ message: string }>("/api/affiliate/application", { acceptTerms: applicationTerms });
      setNotice(result.message);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not submit the affiliate application."); }
    finally { setApplicationBusy(false); }
  };

  const lockWallet = useCallback(async () => {
    await walletApi("/api/wallet/pin/lock").catch(() => undefined);
    setWalletStatus((current) => current ? { ...current, unlocked: false } : current);
    setPinMode("verify"); setSummary(null); setActivity([]); setAdmin(null);
  }, []);
  useEffect(() => {
    if (!walletStatus?.unlocked) return;
    const timer = window.setTimeout(() => { void lockWallet(); }, 10 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [lockWallet, walletStatus?.unlocked]);
  useEffect(() => () => {
    void supabase.auth.getSession().then(({ data: { session } }) => session?.access_token && fetch("/api/wallet/pin/lock", { method: "POST", credentials: "include", keepalive: true, headers: { Authorization: `Bearer ${session.access_token}` } }).catch(() => undefined)).catch(() => undefined);
  }, []);

  const unlock = async () => {
    if (pinMode === "reset" && !captchaToken) { setError("Please complete the security verification."); return; }
    const unlocked = await run(async () => {
      if (pinMode === "setup") await walletApi("/api/wallet/pin/setup", { pin, confirmPin });
      else if (pinMode === "reset") await walletApi("/api/wallet/pin/reset", { password, pin, confirmPin, captchaToken });
      else await walletApi("/api/wallet/pin/verify", { pin });
      setWalletStatus({ hasPin: true, unlocked: true }); setPin(""); setConfirmPin(""); setPassword("");
    }, pinMode === "setup" ? "Affiliate Wallet activated and unlocked." : "Affiliate Wallet unlocked.");
    if (!unlocked) setWalletStatus((current) => current ? { ...current, unlocked: false } : current);
    if (pinMode === "reset") { setCaptchaToken(null); setCaptchaReset((value) => value + 1); }
  };

  const paySubscription = () => run(async () => {
    await walletApi("/api/wallet/subscribe", { plan: subscriptionPlan, pin: subscriptionPin });
    setSubscriptionPin("");
  }, "Subscription paid from affiliate earnings.");
  const transferReferral = () => {
    const idempotencyKey = referralTransferKey || crypto.randomUUID();
    setReferralTransferKey(idempotencyKey); sessionStorage.setItem("ahbee-wallet-referral-transfer-key", idempotencyKey);
    return run(async () => {
      await walletApi("/api/wallet/referral-transfer", { pin: actionPin, amount: Number(amount), currency: summary?.displayCurrency, idempotencyKey });
      setReferralTransferKey(null); sessionStorage.removeItem("ahbee-wallet-referral-transfer-key"); setAmount(""); setActionPin("");
    }, "Referral earnings moved to subscription balance.");
  };

  const confirmCountry = async () => {
    const country = countrySelection === "other" ? otherCountry.trim() : countrySelection;
    if (!country) return;
    setSavingCountry(true); setError("");
    try { const { error: updateError } = await supabase.auth.updateUser({ data: { country_name: country } }); if (updateError) throw updateError; await loadPrivate(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save your country."); }
    finally { setSavingCountry(false); }
  };

  const changePin = () => run(async () => {
    await walletApi("/api/wallet/pin/change", { currentPin: securityCurrentPin, pin: securityNewPin, confirmPin: securityConfirmPin });
    setSecurityCurrentPin(""); setSecurityNewPin(""); setSecurityConfirmPin("");
  }, "Your wallet PIN has been changed.", false);
  const copyReferral = async () => {
    if (!summary?.referral.code) return;
    try { await navigator.clipboard.writeText(`${window.location.origin}/register?ref=${encodeURIComponent(summary.referral.code)}`); setNotice("Affiliate link copied."); }
    catch { setError("Could not copy the affiliate link. Select and copy it manually."); }
  };
  const reviewReward = (rewardId: string, decision: "approve" | "reject") => run(() => walletApi("/api/wallet/admin/reward", { rewardId, decision }), `Referral reward ${decision === "approve" ? "approved" : "rejected"}.`);
  const writeOffCase = async (caseId: string, note: string): Promise<void> => { await run(() => walletApi("/api/wallet/admin/reconciliation", { caseId, note }), "Reconciliation write-off audited."); };
  const saveAdminSettings = () => run(() => walletApi("/api/wallet/admin/settings", {
    minimumNaira: Math.round(n(adminSettings?.minimum_amount_kobo) / 100), fixedFeeNaira: Math.round(n(adminSettings?.fixed_fee_kobo) / 100),
    feeBasisPoints: n(adminSettings?.fee_basis_points), withdrawalsEnabled: !!adminSettings?.withdrawals_enabled,
    commissionBasisPoints: n(adminSettings?.commission_basis_points), recurringCommissionsEnabled: !!adminSettings?.recurring_commissions_enabled,
    internationalWithdrawalsEnabled: !!adminSettings?.international_withdrawals_enabled,
  }), "Wallet settings saved.");

  const filteredActivity = useMemo(() => {
    const now = Date.now();
    const cutoff = dateRange === "30" ? now - 30 * 86400000 : dateRange === "90" ? now - 90 * 86400000 : dateRange === "365" ? now - 365 * 86400000 : 0;
    return activity.filter((item) => (activityType === "all" || (activityType === "subscription" && ["subscription", "subscription_payment"].includes(item.kind)) || (activityType === "referrals" && item.kind.includes("referral")) || (activityType === "withdrawals" && item.kind === "withdrawal")) && new Date(item.created_at).getTime() >= cutoff);
  }, [activity, activityType, dateRange]);

  if (loading) return <div className="mx-auto w-full max-w-5xl animate-pulse space-y-4 p-4"><div className="h-48 rounded-3xl bg-muted" /><div className="h-32 rounded-2xl bg-muted" /></div>;
  if (accessAllowed === false) return application ? <AffiliateApplication data={application} termsAccepted={applicationTerms} busy={applicationBusy} error={error} notice={notice} onTermsChange={setApplicationTerms} onApply={() => void submitApplication()} /> : <div className="mx-auto w-full max-w-xl px-3 py-10"><Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Affiliate programme status unavailable</CardTitle><CardDescription>{error || "We could not verify your application. Please try again."}</CardDescription></CardHeader><CardContent><Button variant="outline" onClick={() => void load()}>Try again</Button></CardContent></Card></div>;
  if (adminOnly) return <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 px-3 pb-8 sm:px-4"><section className="rounded-[26px] bg-primary p-6 text-primary-foreground"><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground/75">Verified administrator</p><h1 className="mt-2 text-2xl font-bold">Affiliate payout management</h1><p className="mt-2 text-sm text-primary-foreground/80">Review approved affiliates’ payout requests and record manual transfers without activating an affiliate wallet for this account.</p></section>{error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Manual affiliate payouts</CardTitle><CardDescription>Review requests, arrange bank transfers separately, then record the transfer reference.</CardDescription></CardHeader><CardContent>{admin ? <WalletAdminPayouts payouts={admin.withdrawals} busy={busy} onUpdated={loadAdmin} /> : <Button variant="outline" onClick={() => void load()}>Reload administration</Button>}</CardContent></Card>{admin && <><Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Referral rewards to review</CardTitle><CardDescription>Existing referral commission review remains available.</CardDescription></CardHeader><CardContent className="space-y-2">{admin.rewards.filter((reward) => reward.status === "pending").map((reward) => <div key={reward.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="font-semibold">{money(reward.amount_kobo)} · {reward.commission_basis_points / 100}%</p><p className="break-all text-xs text-muted-foreground">{reward.payment_reference}</p></div><div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void reviewReward(reward.id, "approve")}>Approve</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void reviewReward(reward.id, "reject")}>Reject</Button></div></div>)}{!admin.rewards.some((reward) => reward.status === "pending") && <p className="text-sm text-muted-foreground">No pending rewards.</p>}</CardContent></Card><WalletAdminRiskPanels data={admin} busy={busy} formatMoney={money} onWriteOff={writeOffCase} /></>}</div>;
  if (!walletStatus?.unlocked) return <div className="mx-auto w-full max-w-xl px-3 py-8 sm:px-4 sm:py-16">
    <Card className="overflow-hidden rounded-[28px] border-border bg-card text-card-foreground shadow-xl"><div className="bg-primary px-5 py-6 text-primary-foreground sm:px-8"><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground/75">Administrator-approved affiliate</p><h1 className="mt-2 text-2xl font-bold">{pinMode === "setup" ? "Activate Affiliate Wallet" : pinMode === "reset" ? "Reset wallet PIN" : "Unlock Affiliate Wallet"}</h1><p className="mt-2 text-sm leading-6 text-primary-foreground/80">{pinMode === "setup" ? "Your signed-in, confirmed affiliate email is matched to the code issued by the administrator. Create a four-digit PIN to activate your wallet." : "Your PIN protects your affiliate earnings, payout details and transaction history."}</p></div>
      <CardContent className="space-y-4 p-5 sm:p-8">{error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        {pinMode === "reset" && <><div className="space-y-2"><Label htmlFor="wallet-password">Account password</Label><Input id="wallet-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="bg-background text-foreground" /></div><TurnstileWidget resetSignal={captchaReset} onToken={setCaptchaToken} onExpired={() => setError("Security verification expired. Please try again.")} /></>}
        <div className="space-y-2"><Label htmlFor="wallet-pin">{pinMode === "verify" ? "Four-digit PIN" : "New four-digit PIN"}</Label><Input id="wallet-pin" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="one-time-code" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} onKeyDown={(e) => { if (e.key === "Enter" && pinMode === "verify") void unlock(); }} className="h-12 bg-background text-center text-xl tracking-[0.7em] text-foreground" /></div>
        {pinMode !== "verify" && <div className="space-y-2"><Label htmlFor="wallet-confirm-pin">Confirm PIN</Label><Input id="wallet-confirm-pin" type="password" inputMode="numeric" maxLength={4} value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="h-12 bg-background text-center text-xl tracking-[0.7em] text-foreground" /></div>}
        <Button className="h-12 w-full" disabled={busy || pin.length !== 4 || (pinMode !== "verify" && confirmPin.length !== 4) || (pinMode === "reset" && (!password || !captchaToken))} onClick={() => void unlock()}>{busy ? "Please wait…" : pinMode === "setup" ? "Create PIN and activate wallet" : pinMode === "reset" ? "Verify account and reset PIN" : "Unlock wallet"}</Button>
        {walletStatus?.hasPin && <button type="button" className="w-full text-center text-sm font-semibold text-muted-foreground hover:text-primary" onClick={() => { const nextMode = pinMode === "reset" ? "verify" : "reset"; setPinMode(nextMode); if (nextMode !== "reset") { setCaptchaToken(null); setCaptchaReset((value) => value + 1); } setPin(""); setConfirmPin(""); setError(""); }}>{pinMode === "reset" ? "Back to PIN entry" : "Forgot PIN? Reset with account password"}</button>}
        <p className="text-center text-xs text-muted-foreground">PINs use a salted server-side scrypt verifier, five-attempt lockout and a short-lived secure session.</p>
      </CardContent>
    </Card>
  </div>;

  if (!summary) return <div className="mx-auto max-w-xl p-4"><Card><CardContent className="space-y-3 p-6 text-center"><p>{error || "Loading affiliate account…"}</p><Button variant="outline" onClick={() => void load()}>Try again</Button></CardContent></Card></div>;
  if (!summary.countryName) return <div className="mx-auto max-w-xl p-4"><Card><CardHeader><CardTitle>Confirm your country</CardTitle><CardDescription>Country details determine which payout options are available.</CardDescription></CardHeader><CardContent className="space-y-3"><Select value={countrySelection} onValueChange={setCountrySelection}><SelectTrigger><SelectValue placeholder="Select your country" /></SelectTrigger><SelectContent><SelectItem value="Nigeria">Nigeria</SelectItem><SelectItem value="Ghana">Ghana</SelectItem><SelectItem value="Kenya">Kenya</SelectItem><SelectItem value="South Africa">South Africa</SelectItem><SelectItem value="United States">United States</SelectItem><SelectItem value="United Kingdom">United Kingdom</SelectItem><SelectItem value="Canada">Canada</SelectItem><SelectItem value="other">Other country</SelectItem></SelectContent></Select>{countrySelection === "other" && <Input value={otherCountry} onChange={(e) => setOtherCountry(e.target.value)} placeholder="Country name" />}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button className="w-full" disabled={savingCountry || !countrySelection || (countrySelection === "other" && !otherCountry.trim())} onClick={() => void confirmCountry()}>{savingCountry ? "Saving…" : "Confirm country"}</Button></CardContent></Card></div>;

  const tabs: Array<{ key: Tab; label: string; icon: typeof WalletCards }> = [
    { key: "overview", label: "Overview", icon: WalletCards }, { key: "activity", label: "Activity", icon: History }, { key: "payouts", label: "Payouts", icon: CreditCard }, { key: "referrals", label: "Referrals", icon: Sparkles }, { key: "security", label: "Security", icon: ShieldCheck }, ...(admin ? [{ key: "admin" as const, label: "Admin", icon: BadgeCheck }] : []),
  ];
  const availableNgnKobo = n(summary.referral.available) + n(summary.wallet.withdrawable_balance_kobo);
  const walletCurrency = summary.displayCurrency;
  return <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 px-2 pb-8 sm:space-y-6 sm:px-4">
    <section className="overflow-hidden rounded-[26px] bg-primary px-5 py-6 text-primary-foreground sm:px-8 sm:py-8"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground/75"><WalletCards className="size-4" /> Affiliate Wallet</p><h1 className="mt-2 text-2xl font-bold sm:text-3xl">Your affiliate earnings, in view.</h1><p className="mt-2 max-w-xl text-sm text-primary-foreground/80">Referral tracking, approved earnings, subscription use and Nigerian manual payouts.</p></div><div className="flex gap-2"><Button variant="ghost" size="icon" className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" onClick={() => setShowBalance((value) => !value)} aria-label={showBalance ? "Hide balances" : "Show balances"}>{showBalance ? "◉" : "○"}</Button><Button variant="ghost" size="icon" className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" onClick={() => void run(async () => { await loadPrivate(); await loadAdmin(); }, "Wallet refreshed.", false)} aria-label="Refresh wallet">↻</Button><Button variant="ghost" size="icon" className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" onClick={() => void lockWallet()} aria-label="Lock wallet"><LockKeyhole className="size-4" /></Button></div></div>
      <div className="mt-6 grid gap-3 border-t border-primary-foreground/20 pt-5 sm:grid-cols-3"><div><p className="text-xs text-primary-foreground/75">Total affiliate earnings</p><p className="mt-1 text-2xl font-bold">{showBalance ? money(summary.referral.earned, walletCurrency) : "••••"}</p></div><div className="rounded-xl bg-primary-foreground/10 p-3"><p className="text-xs text-primary-foreground/75">Available earnings</p><p className="mt-1 text-xl font-bold">{showBalance ? money(walletCurrency === "NGN" ? availableNgnKobo : summary.referral.available, walletCurrency) : "••••"}</p></div><div className="rounded-xl bg-orange-500/20 p-3"><p className="text-xs text-orange-100">Successful paid referrals</p><p className="mt-1 text-xl font-bold">{summary.referral.successful} <span className="text-sm font-normal">/ {summary.referral.registrations} referrals</span></p></div></div>
    </section>
    {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}{notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    <nav className="flex min-w-0 flex-wrap gap-1 rounded-2xl border border-border bg-card p-2" aria-label="Affiliate Wallet sections">{tabs.map(({ key, label, icon: Icon }) => <button key={key} onClick={() => { setNotice(""); setTab(key); }} className={`flex min-w-0 flex-1 basis-[calc(50%-0.25rem)] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold sm:flex-none ${tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}><Icon className="size-4" />{label}</button>)}</nav>

    {summary.displayCurrency === "USD" && <p className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm font-medium text-foreground">International withdrawals are available once your approved referral earnings reach $100. You can also use your approved earnings towards a subscription.</p>}
    {tab === "overview" && <div className="space-y-5"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
      ["Pending bonuses", money(summary.referral.pending, walletCurrency)], ["Available bonuses", money(summary.referral.available, walletCurrency)], ["Subscription spend", summary.subscriptionSpendByCurrency.map((row) => money(row.amountMinor, row.currency)).join(" + ") || money(0, walletCurrency)], ["Affiliate code", summary.referral.code || "Not assigned"],
    ].map(([label, value]) => <Card key={label} className="border-border bg-card text-card-foreground"><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words text-xl font-bold">{showBalance || label === "Affiliate code" ? value : "••••"}</p></CardContent></Card>)}</div>
      {summary.displayCurrency === "USD" && <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Use approved earnings for a subscription</CardTitle><CardDescription>Transfer approved USD referral earnings to your subscription balance, then pay from that balance. Pricing-page purchases remain available separately.</CardDescription></CardHeader><CardContent className="space-y-3"><p className="rounded-xl bg-muted p-3 text-sm">Approved referral earnings: <strong>{money(summary.referral.available, "USD")}</strong> · Subscription balance: <strong>{money(summary.currencyBalanceMinor, "USD")}</strong></p><Label htmlFor="usd-referral-transfer-amount">Transfer approved earnings (USD)</Label><Input id="usd-referral-transfer-amount" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="bg-background text-foreground" /><Input type="password" inputMode="numeric" maxLength={4} value={actionPin} onChange={(event) => setActionPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Wallet PIN to transfer earnings" className="bg-background text-foreground placeholder:text-muted-foreground" /><Button className="w-full" disabled={busy || !amount || Number(amount) <= 0 || Number(amount) * 100 > summary.referral.available || actionPin.length !== 4} onClick={() => void transferReferral()}>Transfer approved earnings</Button><Select value={subscriptionPlan} onValueChange={(value) => setSubscriptionPlan(value as "growth" | "business_pro")}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="growth">Growth · {money(500, "USD")}/month</SelectItem><SelectItem value="business_pro">Business Pro · {money(1000, "USD")}/month</SelectItem></SelectContent></Select><Input type="password" inputMode="numeric" maxLength={4} value={subscriptionPin} onChange={(event) => setSubscriptionPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Wallet PIN to pay" className="bg-background text-foreground placeholder:text-muted-foreground" /><Button className="w-full" disabled={busy || subscriptionPin.length !== 4} onClick={() => void paySubscription()}>Pay {money(subscriptionPlan === "growth" ? 500 : 1000, "USD")} from subscription balance</Button><Button asChild variant="outline" className="w-full"><Link to="/pricing">Buy subscription on Pricing</Link></Button></CardContent></Card>}
        <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Recent affiliate activity</CardTitle><CardDescription>Referral bonuses, subscription spend and withdrawal history</CardDescription></CardHeader><CardContent className="space-y-2">{activity.slice(0, 5).map((row) => <div key={row.id} className="flex min-w-0 justify-between gap-3 border-b border-border py-2 text-sm last:border-0"><div className="min-w-0"><p className="truncate font-medium">{row.description}</p><p className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleDateString()}</p></div><Badge variant="secondary" className="capitalize">{row.status}</Badge></div>)}{!activity.length && <p className="text-sm text-muted-foreground">Your affiliate activity will appear here.</p>}</CardContent></Card></div>

    }

    {tab === "activity" && <Card className="border-border bg-card text-card-foreground"><CardHeader className="gap-3 sm:flex-row sm:items-end sm:justify-between"><div><CardTitle>Affiliate transaction history</CardTitle><CardDescription>Complete history for earnings, subscription use and withdrawals.</CardDescription></div><div className="flex flex-wrap gap-2"><Select value={activityType} onValueChange={setActivityType}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All activity</SelectItem><SelectItem value="subscription">Subscriptions</SelectItem><SelectItem value="referrals">Referrals</SelectItem><SelectItem value="withdrawals">Withdrawals</SelectItem></SelectContent></Select><Select value={dateRange} onValueChange={setDateRange}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Any time</SelectItem><SelectItem value="30">30 days</SelectItem><SelectItem value="90">90 days</SelectItem><SelectItem value="365">One year</SelectItem></SelectContent></Select></div></CardHeader><CardContent className="divide-y divide-border">{filteredActivity.length ? filteredActivity.map((row) => <div key={row.id} className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words font-medium">{row.description}</p><p className="break-all text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()} · {row.reference}</p></div><div className="flex items-center gap-2"><Badge variant="secondary" className="capitalize">{row.status}</Badge><span className="font-semibold">{money(row.amount_kobo, row.currency || "NGN")}</span></div></div>) : <p className="py-8 text-center text-sm text-muted-foreground">No matching transactions.</p>}</CardContent></Card>}

    {tab === "payouts" && (summary.withdrawal.payoutCountrySupported ? <WalletManualPayouts availableKobo={availableNgnKobo} /> : <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>International withdrawals are not available yet</CardTitle><CardDescription>Your referral earnings remain available for subscription purchases. No payout bank details are requested for international accounts.</CardDescription></CardHeader><CardContent><Button asChild variant="outline"><Link to="/pricing">Manage subscription</Link></Button></CardContent></Card>)}

    {tab === "referrals" && <div className="grid gap-5 lg:grid-cols-2"><Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Your affiliate link</CardTitle><CardDescription>Only an administrator-issued affiliate code grants wallet eligibility. Using another person’s code does not make you an affiliate.</CardDescription></CardHeader><CardContent className="space-y-4">{summary.referral.code ? <><code className="block break-all rounded-xl bg-muted p-3 text-sm">{window.location.origin}/register?ref={summary.referral.code}</code><Button onClick={() => void copyReferral()}>Copy affiliate link</Button></> : <p className="text-sm text-muted-foreground">An administrator must approve and issue an affiliate code to your account.</p>}<div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-muted p-3"><p className="text-xs text-muted-foreground">Total referrals</p><p className="text-2xl font-bold">{summary.referral.registrations}</p></div><div className="rounded-xl bg-muted p-3"><p className="text-xs text-muted-foreground">Successful paid referrals</p><p className="text-2xl font-bold">{summary.referral.successful}</p></div></div></CardContent></Card><Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Earnings summary</CardTitle><CardDescription>Bonuses are added after verified qualifying subscription payments and administrator review.</CardDescription></CardHeader><CardContent className="space-y-2"><p className="flex justify-between gap-3 rounded-xl bg-muted p-3 text-sm"><span>Total affiliate earnings</span><strong>{money(summary.referral.earned, walletCurrency)}</strong></p><p className="flex justify-between gap-3 rounded-xl bg-muted p-3 text-sm"><span>Pending bonuses</span><strong>{money(summary.referral.pending, walletCurrency)}</strong></p><p className="flex justify-between gap-3 rounded-xl bg-muted p-3 text-sm"><span>Available bonuses</span><strong>{money(summary.referral.available, walletCurrency)}</strong></p></CardContent></Card></div>}

    {tab === "security" && <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-emerald-600" /> Wallet security</CardTitle></CardHeader><CardContent className="grid gap-5 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="current-pin">Current PIN</Label><Input id="current-pin" type="password" inputMode="numeric" maxLength={4} value={securityCurrentPin} onChange={(e) => setSecurityCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="bg-background text-foreground" /><Label htmlFor="new-pin">New PIN</Label><Input id="new-pin" type="password" inputMode="numeric" maxLength={4} value={securityNewPin} onChange={(e) => setSecurityNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="bg-background text-foreground" /><Label htmlFor="confirm-new-pin">Confirm new PIN</Label><Input id="confirm-new-pin" type="password" inputMode="numeric" maxLength={4} value={securityConfirmPin} onChange={(e) => setSecurityConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="bg-background text-foreground" /><Button disabled={busy || securityCurrentPin.length !== 4 || securityNewPin.length !== 4 || securityConfirmPin.length !== 4} onClick={() => void changePin()}>Change wallet PIN</Button><Button variant="outline" onClick={() => void lockWallet()}>Lock Affiliate Wallet now</Button></div><ul className="space-y-3 text-sm text-muted-foreground"><li>Five failed attempts trigger a temporary lockout.</li><li>Forgot PIN recovery requires account password verification.</li></ul></CardContent></Card>}

    {tab === "admin" && admin && adminSettings && <div className="space-y-5"><div className="grid gap-3 sm:grid-cols-3">{[["Pending rewards", money(admin.metrics.pendingRewardsKobo)], ["Payout requests", money(admin.metrics.outstandingWithdrawalsKobo)], ["Available earnings liability", money(admin.metrics.withdrawableLiabilityKobo)]].map(([label, value]) => <Card key={label} className="border-border bg-card text-card-foreground"><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></CardContent></Card>)}</div>
      <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Manual affiliate payouts</CardTitle><CardDescription>Review requests, arrange bank transfers outside Paystack, then record the transfer reference to mark paid.</CardDescription></CardHeader><CardContent><WalletAdminPayouts payouts={admin.withdrawals} busy={busy} onUpdated={loadAdmin} /></CardContent></Card>
      <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Referral rewards to review</CardTitle><CardDescription>Existing commission rules remain unchanged.</CardDescription></CardHeader><CardContent className="space-y-2">{admin.rewards.filter((reward) => reward.status === "pending").length ? admin.rewards.filter((reward) => reward.status === "pending").map((reward) => <div key={reward.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="font-semibold">{money(reward.amount_kobo)} · {reward.commission_basis_points / 100}%</p><p className="break-all text-xs text-muted-foreground">{reward.recurring_charge ? "Recurring charge" : "First qualifying charge"} · {reward.payment_reference}</p></div><div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void reviewReward(reward.id, "approve")}>Approve</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void reviewReward(reward.id, "reject")}>Reject</Button></div></div>) : <p className="text-sm text-muted-foreground">No pending rewards.</p>}</CardContent></Card>
      <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle>Affiliate wallet policy</CardTitle><CardDescription>Only approved Nigerian affiliates can request manual payouts.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2"><div><Label>Commission rate (%)</Label><Input type="number" min="0" max="100" step="0.1" value={adminSettings.commission_basis_points / 100} onChange={(e) => setAdminSettings({ ...adminSettings, commission_basis_points: Math.round(n(e.target.value) * 100) })} className="bg-background text-foreground" /></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={adminSettings.recurring_commissions_enabled} onChange={(e) => setAdminSettings({ ...adminSettings, recurring_commissions_enabled: e.target.checked })} /> Include recurring subscription payments</label><Button className="sm:col-span-2" disabled={busy} onClick={() => void saveAdminSettings()}>Save audited settings</Button></CardContent></Card>
      <WalletAdminRiskPanels data={admin} busy={busy} formatMoney={money} onWriteOff={writeOffCase} /></div>}
  </div>;
}
