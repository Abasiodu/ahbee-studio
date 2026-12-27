import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowDownToLine, ArrowUpRight, BadgeCheck, Banknote, Check, ChevronRight, CircleHelp, Clock3, Copy, CreditCard, Eye, EyeOff, History, LockKeyhole, LogOut, RefreshCw, ShieldCheck, Sparkles, WalletCards } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { WalletAdminRiskPanels } from "@/components/wallet-admin-risk-panels";
import { WalletBankAccountsPanel } from "@/components/wallet-bank-accounts-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type WalletStatus = { hasPin: boolean; unlocked: boolean };
type Summary = {
  countryName: string | null;
  displayCurrency: "NGN" | "USD";
  fxRate: { usdToNgn: number; asOf: string; source: string } | null;
  wallet: { balance_kobo: number; withdrawable_balance_kobo: number; currency: string };
  currencyBalanceMinor: number;
  referral: { code: string | null; registrations: number; successful: number; earned: number; available: number; transferred: number; pending: number };
  subscription: { plan: string; status: string; provider: string; current_period_end: string | null } | null;
  subscriptionSpendByCurrency: Array<{ currency: string; amountMinor: number }>;
  withdrawal: { withdrawals_enabled: boolean; international_withdrawals_enabled: boolean; minimum_amount_kobo: number; fixed_fee_kobo: number; fee_basis_points: number; payoutCountrySupported: boolean };
};
type Activity = { id: string; reference: string; kind: string; currency?: string; amount_kobo: number; status: string; description: string; created_at: string; withdrawal?: { fee_kobo: number; net_kobo: number; bank_name: string; account_last4: string; status: string } | null; referral?: { available_kobo: number; transferred_kobo: number; reversed_kobo: number } };
type Recipient = { id: string; bank_code: string; bank_name: string; account_name: string; account_last4: string; created_at: string };
type Bank = { code: string; name: string };
type AdminData = {
  rewards: Array<{ id: string; payment_reference: string; referrer_user_id: string; referred_user_id: string; amount_kobo: number; commission_basis_points: number; recurring_charge: boolean; status: string; created_at: string }>;
  withdrawals: Array<{ id: string; user_id: string; reference: string; requested_kobo: number; fee_kobo: number; net_kobo: number; bank_name: string; account_name: string; account_last4: string; status: string; created_at: string }>;
  openDisputes: Array<{ event_type: string; subject_user_id: string; reference: string; details: { dispute_reference?: string }; created_at: string }>;
  reconciliationCases: Array<{ id: string; user_id: string; payment_reference: string; reversal_reference: string; original_liability_kobo: number; outstanding_kobo: number; status: string; created_at: string }>;
  settings: { withdrawals_enabled: boolean; international_withdrawals_enabled: boolean; minimum_amount_kobo: number; fixed_fee_kobo: number; fee_basis_points: number; commission_basis_points: number; recurring_commissions_enabled: boolean };
  metrics: { pendingRewardsKobo: number; outstandingWithdrawalsKobo: number; withdrawableLiabilityKobo: number };
};

type Tab = "overview" | "activity" | "payouts" | "referrals" | "security" | "admin";

const n = (value: unknown) => Number(value || 0);
const money = (minor: number, currency = "NGN") => {
  const code = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return `${(n(minor) / 100).toFixed(2)} ${code || "unknown currency"}`;
  try {
    return new Intl.NumberFormat(code === "NGN" ? "en-NG" : "en-US", { style: "currency", currency: code, maximumFractionDigits: 2 }).format(n(minor) / 100);
  } catch {
    return `${(n(minor) / 100).toFixed(2)} ${code}`;
  }
};
const displayMoney = (minor: number, currency: string) => money(minor, /^[A-Z]{3}$/.test(currency.toUpperCase()) ? currency.toUpperCase() : "NGN");
const displayTotalMoney = (items: Array<{ currency: string; amountMinor: number }>, _displayCurrency?: "NGN" | "USD", _usdToNgn?: number | null) =>
  items.length ? items.map((item) => money(item.amountMinor, item.currency)).join(" + ") : money(0, _displayCurrency || "USD");
const nice = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const subscriptionPrices = { growth: 750000, business_pro: 1500000 } as const;

async function walletApi<T>(path: string, body?: Record<string, unknown>, method = body ? "POST" : "GET"): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Please sign in again to continue.");
  const response = await fetch(path, {
    method,
    credentials: "include",
    headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.statusMessage || payload.message || "That request could not be completed.");
  return payload as T;
}

function Metric({ label, value, detail, icon: Icon, tint }: { label: string; value: string; detail: string; icon: typeof WalletCards; tint: string }) {
  return <Card className="rounded-2xl border-slate-200/80 shadow-sm"><CardContent className="flex items-start justify-between gap-4 p-5"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.13em] text-slate-500">{label}</p><p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div><span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${tint}`}><Icon className="size-5" /></span></CardContent></Card>;
}

function PanelTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-600">{eyebrow}</p><h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-600">{description}</p></div>;
}

function ActivityRow({ item, onVerify, busy }: { item: Activity; onVerify: (reference: string) => void; busy: boolean; displayCurrency?: "NGN" | "USD"; usdToNgn?: number | null }) {
  const isOut = ["subscription", "subscription_payment", "withdrawal"].includes(item.kind);
  const icon = item.kind === "funding" ? ArrowDownLeft : item.kind === "withdrawal" ? Banknote : item.kind.includes("referral") ? Sparkles : CreditCard;
  const Icon = icon;
  const statusStyle = item.status === "success" || item.status === "approved" ? "bg-emerald-50 text-emerald-700" : item.status === "failed" || item.status === "rejected" || item.status === "reversed" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800";
  const currency = item.currency || "NGN";
  return <div className="grid gap-3 border-b border-slate-100 px-4 py-4 last:border-0 sm:grid-cols-[1fr_auto_auto] sm:items-center">
    <div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon className="size-4" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{item.description || nice(item.kind)}</p><p className="mt-0.5 truncate text-xs text-slate-500">{new Date(item.created_at).toLocaleString()} · {item.reference}</p>{item.withdrawal && <p className="mt-1 text-xs text-slate-500">{item.withdrawal.bank_name} ···· {item.withdrawal.account_last4} · Fee {money(item.withdrawal.fee_kobo, "NGN")}</p>}</div></div>
    <p className={`pl-[52px] text-sm font-bold sm:pl-0 ${isOut ? "text-slate-800" : "text-emerald-700"}`}>{isOut ? "−" : "+"}{displayMoney(item.amount_kobo, currency)}</p>
    <div className="ml-[52px] flex items-center gap-2 sm:ml-0"><Badge variant="secondary" className={`w-fit capitalize ${statusStyle}`}>{nice(item.status)}</Badge>{item.kind === "funding" && item.status === "pending" && <Button size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={() => onVerify(item.reference)}>Verify Payment</Button>}</div>
  </div>;
}

export default function WalletPage() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => searchParams.get("tab") === "activity" ? "activity" : "overview");
  const [walletStatus, setWalletStatus] = useState<WalletStatus | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [admin, setAdmin] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showBalance, setShowBalance] = useState(true);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [password, setPassword] = useState("");
  const [pinMode, setPinMode] = useState<"setup" | "verify" | "reset">("verify");
  const [amount, setAmount] = useState("");
  const [fundAmount, setFundAmount] = useState("");
  const [fundPin, setFundPin] = useState("");
  const [subscriptionPlan, setSubscriptionPlan] = useState<"growth" | "business_pro">("growth");
  const [subscriptionPin, setSubscriptionPin] = useState("");
  const [withdrawalKey, setWithdrawalKey] = useState<string | null>(() => sessionStorage.getItem("ahbee-wallet-withdrawal-key"));
  const [referralTransferKey, setReferralTransferKey] = useState<string | null>(() => sessionStorage.getItem("ahbee-wallet-referral-transfer-key"));
  const [selectedRecipient, setSelectedRecipient] = useState("");
  const [actionPin, setActionPin] = useState("");
  const [activityType, setActivityType] = useState("all");
  const [dateRange, setDateRange] = useState("all");
  const [adminSettings, setAdminSettings] = useState<AdminData["settings"] | null>(null);
  const [securityCurrentPin, setSecurityCurrentPin] = useState("");
  const [securityNewPin, setSecurityNewPin] = useState("");
  const [securityConfirmPin, setSecurityConfirmPin] = useState("");
  const [countrySelection, setCountrySelection] = useState("");
  const [otherCountry, setOtherCountry] = useState("");
  const [savingCountry, setSavingCountry] = useState(false);

  const loadPrivate = useCallback(async () => {
    const [overview, history] = await Promise.all([
      walletApi<Summary>("/api/wallet/summary"),
      walletApi<{ transactions: Activity[] }>("/api/wallet/transactions"),
    ]);
    setSummary(overview);
    setActivity(history.transactions);
  }, []);

  const loadBankData = useCallback(async () => {
    try {
      const data = await walletApi<{ recipients: Recipient[]; banks: Bank[] }>("/api/wallet/banks");
      setRecipients(data.recipients);
      setBanks(data.banks);
    } catch (bankError) {
      setError(bankError instanceof Error ? bankError.message : "Could not load payout accounts.");
    }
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
    setLoading(true);
    setError("");
    try {
      const status = await walletApi<WalletStatus>("/api/wallet/pin/status");
      setWalletStatus(status);
      if (status.hasPin && !status.unlocked) setPinMode("verify");
      if (!status.hasPin) setPinMode("setup");
      if (status.unlocked) {
        await loadPrivate();
        await loadAdmin();
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load your wallet.");
    } finally {
      setLoading(false);
    }
  }, [loadAdmin, loadPrivate]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (walletStatus?.unlocked && tab === "payouts") void loadBankData();
  }, [loadBankData, tab, walletStatus?.unlocked]);
  useEffect(() => {
    if (walletStatus?.unlocked && searchParams.get("wallet") === "funding") {
      void loadPrivate();
      setNotice("Paystack return received. Wallet activity has been refreshed.");
    }
  }, [loadPrivate, searchParams, walletStatus?.unlocked]);

  const lockWallet = useCallback(async () => {
    try {
      await walletApi("/api/wallet/pin/lock");
    } catch {
      // Server-side unlock sessions expire even if this lock request cannot be delivered.
    }
    setWalletStatus((current) => current ? { ...current, unlocked: false } : current);
    setPinMode("verify");
    setSummary(null);
    setActivity([]);
    setAdmin(null);
    setRecipients([]);
  }, []);

  useEffect(() => {
    if (!walletStatus?.unlocked) return;
    const timer = window.setTimeout(() => { void lockWallet(); }, 10 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [lockWallet, walletStatus?.unlocked]);

  useEffect(() => () => {
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session?.access_token) return;
      return fetch("/api/wallet/pin/lock", {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: { Authorization: `Bearer ${session.access_token}` },
      }).catch(() => undefined);
    }).catch(() => undefined);
  }, []);

  const filteredActivity = useMemo(() => {
    const now = Date.now();
    const cutoff = dateRange === "30" ? now - 30 * 86400000 : dateRange === "90" ? now - 90 * 86400000 : dateRange === "365" ? now - 365 * 86400000 : 0;
    return activity.filter((item) => {
      const matchesType = activityType === "all" ||
        (activityType === "subscription" && ["subscription", "subscription_payment"].includes(item.kind)) ||
        (activityType === "funding" && item.kind === "funding") ||
        (activityType === "referrals" && item.kind.includes("referral")) ||
        (activityType === "withdrawals" && item.kind === "withdrawal");
      return matchesType && new Date(item.created_at).getTime() >= cutoff;
    });
  }, [activity, activityType, dateRange]);

  const run = async (task: () => Promise<unknown>, success: string, refresh = true) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await task();
      setNotice(success);
      if (refresh) { await loadPrivate(); await loadAdmin(); }
    } catch (taskError) {
      setError(taskError instanceof Error ? taskError.message : "That request could not be completed.");
    } finally { setBusy(false); }
  };

  const fundWallet = () => run(async () => {
    const result = await walletApi<{ authorizationUrl: string }>("/api/wallet/fund", summary?.displayCurrency === "USD"
      ? { amount: Number(fundAmount), currency: "USD", pin: fundPin }
      : { amountNaira: Number(fundAmount), currency: "NGN", pin: fundPin });
    setFundPin("");
    window.location.assign(result.authorizationUrl);
  }, "Opening secure Paystack checkout…", false);

  const verifyFunding = (reference: string) => run(async () => {
    const result = await walletApi<{ ok: boolean; reason?: string }>("/api/wallet/funding/verify", { reference });
    if (!result.ok) throw new Error(result.reason || "Payment could not be applied.");
  }, "Payment verified and wallet refreshed.");

  const paySubscription = () => run(async () => {
    await walletApi("/api/wallet/subscribe", { plan: subscriptionPlan, pin: subscriptionPin });
    setSubscriptionPin("");
  }, "Subscription paid from wallet.");

  const unlock = () => run(async () => {
    if (pinMode === "setup") await walletApi("/api/wallet/pin/setup", { pin, confirmPin });
    else if (pinMode === "reset") await walletApi("/api/wallet/pin/reset", { password, pin, confirmPin });
    else await walletApi("/api/wallet/pin/verify", { pin });
    setWalletStatus({ hasPin: true, unlocked: true });
    setPin(""); setConfirmPin(""); setPassword("");
  }, "Wallet unlocked.", true);

  const changePin = () => run(async () => {
    await walletApi("/api/wallet/pin/change", { currentPin: securityCurrentPin, pin: securityNewPin, confirmPin: securityConfirmPin });
    setSecurityCurrentPin(""); setSecurityNewPin(""); setSecurityConfirmPin("");
  }, "Your wallet PIN has been changed.", false);

  const confirmCountry = async () => {
    const country = countrySelection === "other" ? otherCountry.trim() : countrySelection;
    if (!country) return;
    setSavingCountry(true);
    setError("");
    try {
      const { error: countryError } = await supabase.auth.updateUser({ data: { country_name: country } });
      if (countryError) throw countryError;
      await loadPrivate();
    } catch (countryError) {
      setError(countryError instanceof Error ? countryError.message : "Could not save your country.");
    } finally {
      setSavingCountry(false);
    }
  };

  const requestWithdrawal = () => {
    if (Number(amount) * 100 > n(summary?.wallet.withdrawable_balance_kobo)) {
      setError(`Insufficient withdrawable balance. Available: ${money(n(summary?.wallet.withdrawable_balance_kobo), "NGN")}.`);
      return;
    }
    const idempotencyKey = withdrawalKey || crypto.randomUUID();
    setWithdrawalKey(idempotencyKey);
    sessionStorage.setItem("ahbee-wallet-withdrawal-key", idempotencyKey);
    return run(async () => {
      await walletApi("/api/wallet/withdrawals", { pin: actionPin, amountNaira: Number(amount), recipientId: selectedRecipient, idempotencyKey });
      setWithdrawalKey(null); sessionStorage.removeItem("ahbee-wallet-withdrawal-key"); setAmount(""); setActionPin("");
    }, "Withdrawal request sent for admin review.", true);
  };

  const transferReferral = () => {
    const idempotencyKey = referralTransferKey || crypto.randomUUID();
    setReferralTransferKey(idempotencyKey);
    sessionStorage.setItem("ahbee-wallet-referral-transfer-key", idempotencyKey);
    return run(async () => {
      await walletApi("/api/wallet/referral-transfer", { pin: actionPin, amount: Number(amount), currency: summary?.displayCurrency, idempotencyKey });
      setReferralTransferKey(null); sessionStorage.removeItem("ahbee-wallet-referral-transfer-key"); setAmount(""); setActionPin("");
    }, "Referral earnings moved to your withdrawable balance.", true);
  };


  const copyReferral = async () => {
    if (!summary?.referral.code) return;
    const link = `${window.location.origin}/register?ref=${encodeURIComponent(summary.referral.code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Referral link copied.");
    } catch {
      setError("Could not copy the referral link. You can select and copy it manually.");
    }
  };

  const reviewReward = (rewardId: string, decision: "approve" | "reject") => run(() => walletApi("/api/wallet/admin/reward", { rewardId, decision }), `Referral reward ${decision === "approve" ? "approved" : "rejected"}.`);
  const reviewWithdrawal = (withdrawalId: string, decision: "approve" | "reject") => run(() => walletApi("/api/wallet/admin/withdrawal", { withdrawalId, decision }), `Withdrawal ${decision === "approve" ? "approved" : "rejected"}.`);
  const finalizePayout = (withdrawalId: string) => {
    const otp = window.prompt("Enter the Paystack transfer authorization OTP. Funds remain reserved until Paystack confirms the transfer.");
    if (!otp) return;
    return run(() => walletApi("/api/wallet/admin/payout", { withdrawalId, otp }), "Paystack accepted the OTP; awaiting the signed transfer event.");
  };
  const writeOffCase = (caseId: string, note: string) => run(() => walletApi("/api/wallet/admin/reconciliation", { caseId, note }), "Reconciliation write-off audited.");
  const saveAdminSettings = () => run(() => walletApi("/api/wallet/admin/settings", {
    minimumNaira: Math.round(n(adminSettings?.minimum_amount_kobo) / 100),
    fixedFeeNaira: Math.round(n(adminSettings?.fixed_fee_kobo) / 100),
    feeBasisPoints: n(adminSettings?.fee_basis_points),
    withdrawalsEnabled: !!adminSettings?.withdrawals_enabled,
    commissionBasisPoints: n(adminSettings?.commission_basis_points),
    recurringCommissionsEnabled: !!adminSettings?.recurring_commissions_enabled,
    internationalWithdrawalsEnabled: !!adminSettings?.international_withdrawals_enabled,
  }), "Wallet settings saved.");

  if (loading) return <div className="mx-auto max-w-6xl p-6"><div className="h-52 animate-pulse rounded-3xl bg-orange-50" /><div className="mt-5 grid gap-4 sm:grid-cols-3"><div className="h-32 animate-pulse rounded-2xl bg-slate-100" /><div className="h-32 animate-pulse rounded-2xl bg-slate-100" /><div className="h-32 animate-pulse rounded-2xl bg-slate-100" /></div></div>;

  if (!walletStatus?.unlocked) return <div className="mx-auto max-w-xl px-4 py-8 sm:py-16">
    <Card className="overflow-hidden rounded-[28px] border-orange-200 shadow-xl shadow-orange-100/60">
      <div className="bg-[#17243b] px-6 py-7 text-white sm:px-8"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-orange-400 text-[#17243b]"><LockKeyhole className="size-5" /></span><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-200">Ahbee secure wallet</p><h1 className="mt-1 text-2xl font-bold">{pinMode === "setup" ? "Create Wallet PIN" : pinMode === "reset" ? "Reset your wallet PIN" : "Enter Your Wallet PIN"}</h1></div></div><p className="mt-4 max-w-md text-sm leading-6 text-slate-200">A quick PIN check protects your balances, payout details, and referral earnings.</p></div>
      <CardContent className="space-y-4 p-6 sm:p-8">
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
        {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</p>}
        {pinMode === "reset" && <div className="space-y-2"><Label htmlFor="wallet-password">Account password</Label><Input id="wallet-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>}
        <div className="space-y-2"><Label htmlFor="wallet-pin">{pinMode === "verify" ? "Four-digit PIN" : "New four-digit PIN"}</Label><Input id="wallet-pin" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="one-time-code" className="h-12 rounded-xl text-center text-xl tracking-[0.7em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} onKeyDown={(e) => { if (e.key === "Enter" && pinMode === "verify") void unlock(); }} /></div>
        {pinMode !== "verify" && <div className="space-y-2"><Label htmlFor="wallet-confirm-pin">Confirm PIN</Label><Input id="wallet-confirm-pin" type="password" inputMode="numeric" maxLength={4} className="h-12 rounded-xl text-center text-xl tracking-[0.7em]" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))} /></div>}
        <Button className="h-12 w-full rounded-xl bg-orange-500 font-semibold text-white hover:bg-orange-600" disabled={busy || pin.length !== 4 || (pinMode !== "verify" && confirmPin.length !== 4) || (pinMode === "reset" && !password)} onClick={() => void unlock()}>{busy ? "Please wait…" : pinMode === "setup" ? "Create PIN and open wallet" : pinMode === "reset" ? "Verify account and reset PIN" : "Unlock wallet"}</Button>
        {walletStatus?.hasPin && <button type="button" className="w-full text-center text-sm font-semibold text-slate-600 hover:text-orange-700" onClick={() => { setPinMode(pinMode === "reset" ? "verify" : "reset"); setPin(""); setConfirmPin(""); setError(""); }}>{pinMode === "reset" ? "Back to PIN entry" : "Forgot PIN? Reset with account password"}</button>}
        <p className="text-center text-xs leading-5 text-slate-500">Your wallet PIN is protected by a salted server-side verifier and short-lived secure session.</p>
      </CardContent>
    </Card>
  </div>;

  if (!summary) return <div className="mx-auto max-w-xl px-4 py-12" role="status"><Card className="rounded-2xl border-slate-200"><CardContent className="space-y-4 p-6 text-center"><div className="mx-auto size-8 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" /><p className="text-sm font-semibold text-slate-800">{error ? "Wallet details unavailable" : "Loading your wallet…"}</p>{error && <p role="alert" className="text-sm text-rose-700">{error}</p>}<Button variant="outline" className="rounded-xl" disabled={busy} onClick={() => void run(loadPrivate, "Wallet refreshed.", false)}>{busy ? "Loading…" : "Try again"}</Button></CardContent></Card></div>;

  if (!summary.countryName) return <div className="mx-auto max-w-xl px-3 py-8 sm:px-4 sm:py-12"><Card className="overflow-hidden rounded-[28px] border-orange-200 shadow-lg shadow-orange-100/40"><div className="bg-[#17243b] px-5 py-6 text-white sm:px-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-200">Wallet setup</p><h1 className="mt-2 text-2xl font-bold">Confirm your country</h1><p className="mt-2 text-sm leading-6 text-slate-300">Choose your registered country or residency so we can show the correct wallet currency and payout options. Your existing balances are unchanged.</p></div><CardContent className="space-y-4 p-5 sm:p-7"><div className="space-y-2"><Label htmlFor="wallet-country">Country or residency</Label><Select value={countrySelection} onValueChange={setCountrySelection}><SelectTrigger id="wallet-country" className="w-full rounded-xl"><SelectValue placeholder="Select your country" /></SelectTrigger><SelectContent><SelectItem value="Nigeria">Nigeria</SelectItem><SelectItem value="Ghana">Ghana</SelectItem><SelectItem value="Kenya">Kenya</SelectItem><SelectItem value="South Africa">South Africa</SelectItem><SelectItem value="United States">United States</SelectItem><SelectItem value="United Kingdom">United Kingdom</SelectItem><SelectItem value="Canada">Canada</SelectItem><SelectItem value="other">Other country</SelectItem></SelectContent></Select></div>{countrySelection === "other" && <div className="space-y-2"><Label htmlFor="wallet-other-country">Country name</Label><Input id="wallet-other-country" value={otherCountry} onChange={(event) => setOtherCountry(event.target.value)} maxLength={100} autoComplete="country-name" placeholder="Enter your country" className="rounded-xl" /></div>}{error && <p role="alert" className="text-sm text-rose-700">{error}</p>}<Button className="w-full rounded-xl bg-orange-500 text-white hover:bg-orange-600" disabled={savingCountry || !countrySelection || (countrySelection === "other" && !otherCountry.trim())} onClick={() => void confirmCountry()}>{savingCountry ? "Saving…" : "Confirm country"}</Button></CardContent></Card></div>;

  const tabs: Array<{ key: Tab; label: string; icon: typeof WalletCards }> = [
    { key: "overview", label: "Overview", icon: WalletCards }, { key: "activity", label: "Activity", icon: History }, { key: "payouts", label: "Payouts", icon: Banknote }, { key: "referrals", label: "Referrals", icon: Sparkles }, { key: "security", label: "Security", icon: ShieldCheck }, ...(admin ? [{ key: "admin" as const, label: "Admin", icon: BadgeCheck }] : []),
  ];
  const walletMoney = (minor: number, sourceCurrency = summary.displayCurrency) => displayMoney(minor, sourceCurrency);
  const totalBalance = n(summary?.wallet.balance_kobo) + n(summary?.wallet.withdrawable_balance_kobo);

  return <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 px-2 pb-8 sm:space-y-6 sm:px-4 sm:pb-10">
    <section className="relative min-w-0 overflow-hidden rounded-[24px] bg-[#17243b] px-4 py-5 text-white shadow-lg shadow-slate-300/40 sm:rounded-[28px] sm:px-8 sm:py-8">
      <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full border-[32px] border-white/5" /><div className="pointer-events-none absolute -bottom-24 right-28 size-48 rounded-full bg-orange-400/10" />
      <div className="relative flex flex-wrap items-start justify-between gap-5"><div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-200"><WalletCards className="size-4" /> Ahbee wallet</p><h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Your money, in view.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Track wallet funds, subscription spend, referral rewards, and payout activity in one secure place.</p></div><div className="flex items-center gap-2"><Button variant="ghost" size="icon" className="rounded-xl text-white hover:bg-white/10 hover:text-white" onClick={() => setShowBalance((value) => !value)} aria-label={showBalance ? "Hide balances" : "Show balances"}>{showBalance ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</Button><Button variant="ghost" size="icon" className="rounded-xl text-white hover:bg-white/10 hover:text-white" onClick={() => void run(async () => { await loadPrivate(); await loadAdmin(); }, "Wallet refreshed.", false)} aria-label="Refresh wallet"><RefreshCw className="size-4" /></Button><Button variant="ghost" size="icon" className="rounded-xl text-white hover:bg-white/10 hover:text-white" onClick={() => void lockWallet()} aria-label="Lock wallet"><LogOut className="size-4" /></Button></div></div>
      <div className="relative mt-7 grid gap-5 border-t border-white/10 pt-5 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-end"><div><p className="text-xs font-semibold uppercase tracking-widest text-slate-300">{summary.displayCurrency === "USD" ? "USD wallet balance" : "Total wallet value"}</p><p className="mt-2 text-4xl font-bold tracking-tight">{showBalance ? summary.displayCurrency === "USD" ? money(summary.currencyBalanceMinor, "USD") : money(totalBalance + summary.currencyBalanceMinor, "NGN") : "••••••"}</p><p className="mt-2 text-xs text-slate-300">{summary.displayCurrency === "USD" ? "Legacy NGN funds are preserved separately below." : "Purchased funds + available referral payouts"}</p></div><div className="rounded-2xl bg-white/8 px-4 py-3"><p className="text-xs text-slate-300">{summary.displayCurrency === "USD" ? "Legacy NGN wallet" : "Purchased wallet"}</p><p className="mt-1 text-xl font-bold">{showBalance ? money(n(summary?.wallet.balance_kobo) + (summary?.displayCurrency === "NGN" ? summary.currencyBalanceMinor : 0), "NGN") : "••••"}</p><p className="mt-1 text-[11px] text-slate-400">For plan payments &amp; wallet use</p></div><div className="rounded-2xl bg-orange-400/15 px-4 py-3"><p className="text-xs text-orange-100">{summary.displayCurrency === "USD" ? "Available Referral Earnings" : "Withdrawable Referrals"}</p><p className="mt-1 text-xl font-bold text-orange-100">{showBalance ? summary.displayCurrency === "USD" ? walletMoney(summary.referral.available, "USD") : walletMoney(n(summary.wallet.withdrawable_balance_kobo), summary.wallet.currency || "NGN") : "••••"}</p><p className="mt-1 text-[11px] text-orange-100/70">Kept separate from purchased funds</p></div></div>
    </section>

    {error && <div role="alert" className="flex items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
    {notice && <div role="status" className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notice">×</button></div>}

    <nav className="flex min-w-0 flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:gap-2" aria-label="Wallet sections">{tabs.map(({ key, label, icon: Icon }) => <button key={key} onClick={() => { setNotice(""); setTab(key); }} className={`flex min-w-0 flex-1 basis-[calc(50%-0.375rem)] items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition-colors sm:basis-auto sm:flex-none sm:gap-2 sm:px-4 sm:text-sm ${tab === key ? "bg-[#17243b] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}><Icon className="size-4 shrink-0" />{label}</button>)}</nav>

    {tab === "overview" && summary && <div className="space-y-5"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Referral earnings" value={showBalance ? walletMoney(summary.referral.earned) : "••••"} detail={`${walletMoney(summary.referral.pending)} awaiting review`} icon={Sparkles} tint="bg-violet-100 text-violet-700" /><Metric label="Successful referrals" value={String(summary.referral.successful)} detail={`${summary.referral.registrations} registrations`} icon={BadgeCheck} tint="bg-emerald-100 text-emerald-700" /><Metric label="Subscription spend" value={showBalance ? displayTotalMoney(summary.subscriptionSpendByCurrency, summary.displayCurrency, summary.fxRate?.usdToNgn ?? null) : "••••"} detail="Verified subscription payments" icon={CreditCard} tint="bg-orange-100 text-orange-700" /><Metric label="Available to withdraw" value={showBalance ? walletMoney(summary.referral.available) : "••••"} detail="Approved, not yet transferred" icon={ArrowUpRight} tint="bg-sky-100 text-sky-700" /></div>
      <div className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]"><Card className="rounded-2xl border-slate-200/80"><CardHeader className="flex flex-row items-center justify-between space-y-0"><div><CardTitle className="text-base">Latest activity</CardTitle><CardDescription>Everything moving through your Ahbee wallet</CardDescription></div><Button variant="ghost" size="sm" className="rounded-xl" onClick={() => setTab("activity")}>View all <ChevronRight className="ml-1 size-4" /></Button></CardHeader><CardContent className="px-0 pb-0">{activity.slice(0, 4).length ? activity.slice(0, 4).map((item) => <ActivityRow key={item.id} item={item} displayCurrency={summary.displayCurrency} usdToNgn={summary.fxRate?.usdToNgn ?? null} />) : <p className="px-5 pb-6 text-sm text-slate-500">Your wallet activity will appear here.</p>}</CardContent></Card>
      <Card className="rounded-2xl border-orange-200 bg-orange-50/80"><CardContent className="p-5"><p className="flex items-center gap-2 text-sm font-bold text-slate-900"><ShieldCheck className="size-4 text-orange-600" /> Protected by design</p><p className="mt-2 text-sm leading-6 text-slate-600">Every money movement is authenticated, recorded, and separated from your regular wallet balance.</p><div className="mt-4 space-y-3 text-xs text-slate-600"><p className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> Five-attempt PIN lockout and short unlock sessions</p><p className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> Verified bank account details; full account numbers are not stored here</p><p className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> Admin review before referral rewards or withdrawals</p></div><Button variant="outline" className="mt-5 w-full rounded-xl border-orange-200 bg-white" onClick={() => setTab("security")}><LockKeyhole className="mr-2 size-4" /> Security settings</Button></CardContent></Card></div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4"><div><p className="text-sm font-semibold text-slate-900">Current plan</p><p className="mt-1 text-xs text-slate-500">{summary.subscription ? `${nice(summary.subscription.plan)} · ${nice(summary.subscription.status)} · via ${nice(summary.subscription.provider)}` : "Free plan · no active paid subscription"}</p></div><Button asChild variant="outline" className="rounded-xl"><Link to="/pricing">Manage subscription <ChevronRight className="ml-1 size-4" /></Link></Button></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="rounded-2xl border-slate-200/80"><CardHeader><PanelTitle eyebrow="Add funds" title="Fund your wallet" description={summary.displayCurrency === "USD" ? "Paystack checkout is charged and recorded directly in USD." : "Paystack checkout is charged and recorded in NGN."} /></CardHeader><CardContent className="space-y-3"><div className="space-y-2"><Label htmlFor="wallet-fund-amount">Amount in {summary.displayCurrency}</Label><Input id="wallet-fund-amount" type="number" min={summary.displayCurrency === "USD" ? "10" : "1000"} max={summary.displayCurrency === "USD" ? "10000" : "1000000"} step={summary.displayCurrency === "USD" ? "0.01" : "1"} inputMode="decimal" value={fundAmount} onChange={(event) => setFundAmount(event.target.value)} placeholder={summary.displayCurrency === "USD" ? "$10.00–$10,000.00" : "₦1,000–₦1,000,000"} className="rounded-xl" /></div><div className="space-y-2"><Label htmlFor="wallet-fund-pin">Confirm with wallet PIN</Label><Input id="wallet-fund-pin" type="password" inputMode="numeric" maxLength={4} value={fundPin} onChange={(event) => setFundPin(event.target.value.replace(/\D/g, "").slice(0, 4))} className="rounded-xl" /></div><Button className="w-full rounded-xl bg-orange-500 text-white hover:bg-orange-600" disabled={busy || !fundAmount || fundPin.length !== 4} onClick={() => void fundWallet()}><ArrowDownToLine className="mr-2 size-4" /> Continue to funding</Button></CardContent></Card>
        <Card className="rounded-2xl border-slate-200/80"><CardHeader><PanelTitle eyebrow="Subscription spending" title="Pay a plan from wallet" description={summary.displayCurrency === "USD" ? "Use your USD wallet, including transferred referral earnings, to pay for a subscription." : "Choose a plan and confirm the wallet transaction with your PIN."} /></CardHeader><CardContent className="space-y-3"><div className="space-y-2"><Label htmlFor="wallet-subscription-plan">Plan</Label><Select value={subscriptionPlan} onValueChange={(value) => setSubscriptionPlan(value as "growth" | "business_pro")}><SelectTrigger id="wallet-subscription-plan" className="rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="growth">Growth · {summary.displayCurrency === "USD" ? money(500, "USD") : walletMoney(subscriptionPrices.growth)} / month</SelectItem><SelectItem value="business_pro">Business Pro · {summary.displayCurrency === "USD" ? money(1000, "USD") : walletMoney(subscriptionPrices.business_pro)} / month</SelectItem></SelectContent></Select></div><div className="space-y-2"><Label htmlFor="wallet-subscription-pin">Confirm with wallet PIN</Label><Input id="wallet-subscription-pin" type="password" inputMode="numeric" maxLength={4} value={subscriptionPin} onChange={(event) => setSubscriptionPin(event.target.value.replace(/\D/g, "").slice(0, 4))} className="rounded-xl" /></div><Button variant="outline" className="w-full rounded-xl" disabled={busy || subscriptionPin.length !== 4} onClick={() => void paySubscription()}><CreditCard className="mr-2 size-4" /> Pay {summary.displayCurrency === "USD" ? money(subscriptionPlan === "growth" ? 500 : 1000, "USD") : walletMoney(subscriptionPrices[subscriptionPlan])} from wallet</Button></CardContent></Card>
      </div>
      </div>}

    {tab === "activity" && <Card className="rounded-2xl border-slate-200/80"><CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between"><PanelTitle eyebrow="Wallet ledger" title="Activity &amp; history" description="A single, date-filterable timeline for deposits, subscriptions, referral rewards, and payouts." /><div className="flex flex-wrap gap-2"><Select value={activityType} onValueChange={setActivityType}><SelectTrigger className="w-[145px] rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All activity</SelectItem><SelectItem value="funding">Deposits</SelectItem><SelectItem value="subscription">Subscriptions</SelectItem><SelectItem value="referrals">Referrals</SelectItem><SelectItem value="withdrawals">Withdrawals</SelectItem></SelectContent></Select><Select value={dateRange} onValueChange={setDateRange}><SelectTrigger className="w-[140px] rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Any time</SelectItem><SelectItem value="30">Last 30 days</SelectItem><SelectItem value="90">Last 90 days</SelectItem><SelectItem value="365">Last year</SelectItem></SelectContent></Select></div></CardHeader><CardContent className="px-0 pb-0">{filteredActivity.length ? filteredActivity.map((item) => <ActivityRow key={item.id} item={item} busy={busy} onVerify={verifyFunding} displayCurrency={summary?.displayCurrency || "NGN"} usdToNgn={summary?.fxRate?.usdToNgn ?? null} />) : <div className="px-5 py-12 text-center"><Clock3 className="mx-auto size-8 text-slate-300" /><p className="mt-3 text-sm font-medium text-slate-700">No matching activity</p><p className="mt-1 text-xs text-slate-500">Try changing the filters or come back after your next transaction.</p></div>}</CardContent></Card>}

    {tab === "payouts" && summary && (!summary.withdrawal.payoutCountrySupported ? <Card className="mx-auto w-full max-w-2xl rounded-2xl border-orange-200 bg-orange-50/70"><CardContent className="space-y-4 p-5 sm:p-7"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-orange-100 text-orange-700"><Banknote className="size-5" /></span><div className="min-w-0"><h2 className="text-lg font-bold text-slate-900">International withdrawals coming soon</h2><p className="mt-1 text-sm leading-6 text-slate-700">Bank withdrawals are currently available only for verified Nigerian country or residency details. Your USD wallet and referral earnings remain available for subscriptions.</p></div></div><Button variant="outline" className="w-full rounded-xl border-orange-200 bg-white sm:w-auto" onClick={() => setTab("overview")}>Use USD wallet for a subscription</Button></CardContent></Card> : <div className="grid min-w-0 gap-5 lg:grid-cols-2"><Card className="min-w-0 rounded-2xl border-slate-200/80"><CardHeader><PanelTitle eyebrow="Withdrawable funds" title="Request a payout" description="Only approved referral earnings are withdrawable. Your purchased wallet balance stays separate." /></CardHeader><CardContent className="space-y-4"><div className="rounded-xl bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="text-slate-600">Available referral earnings</span><strong className="text-slate-900">{walletMoney(summary.referral.available, "NGN")}</strong></div><div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>Withdrawable wallet</span><span>{walletMoney(summary.wallet.withdrawable_balance_kobo, "NGN")}</span></div></div>{!summary.withdrawal.withdrawals_enabled && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Withdrawals are temporarily paused. Your referral balance remains safe and available.</p>}<div className="space-y-2"><Label htmlFor="payout-account">Payout account</Label><Select value={selectedRecipient} onValueChange={setSelectedRecipient}><SelectTrigger id="payout-account" className="w-full rounded-xl"><SelectValue placeholder="Select a verified account" /></SelectTrigger><SelectContent>{recipients.map((recipient) => <SelectItem value={recipient.id} key={recipient.id}>{recipient.bank_name} ···· {recipient.account_last4}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label htmlFor="payout-amount">Amount in naira</Label><Input id="payout-amount" type="number" min={n(summary.withdrawal.minimum_amount_kobo) / 100} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Minimum ${money(summary.withdrawal.minimum_amount_kobo)}`} className="w-full rounded-xl" /></div><div className="space-y-2"><Label htmlFor="payout-pin">Confirm with wallet PIN</Label><Input id="payout-pin" type="password" inputMode="numeric" maxLength={4} value={actionPin} onChange={(e) => setActionPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4-digit PIN" className="w-full rounded-xl" /></div><p className="text-xs leading-5 text-slate-500">Estimated fee: {money(summary.withdrawal.fixed_fee_kobo + Math.ceil(Number(amount || 0) * 100 * summary.withdrawal.fee_basis_points / 10000))}. Payouts are reserved immediately and sent only after administrator review.</p><Button className="w-full rounded-xl bg-orange-500 text-white hover:bg-orange-600" disabled={busy || !summary.withdrawal.withdrawals_enabled || !selectedRecipient || !amount || actionPin.length !== 4} onClick={() => void requestWithdrawal()}><ArrowUpRight className="mr-2 size-4" /> Request withdrawal</Button></CardContent></Card>
      <WalletBankAccountsPanel banks={banks} recipients={recipients} busy={busy} request={walletApi} onSaved={(recipient) => setRecipients((current) => [recipient, ...current])} onRemoved={(id) => { setRecipients((current) => current.filter((recipient) => recipient.id !== id)); setSelectedRecipient((current) => current === id ? "" : current); }} /></div>)}

    {tab === "referrals" && summary && <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]"><Card className="rounded-2xl border-violet-200 bg-violet-50"><CardHeader><PanelTitle eyebrow="Invite & earn" title="Your referral momentum" description="A successful verified Paystack subscription earns a configurable commission. Every reward is reviewed before it becomes available." /></CardHeader><CardContent><div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-white bg-white/80 p-4"><p className="text-xs text-slate-500">Registered</p><p className="mt-1 text-2xl font-bold">{summary.referral.registrations}</p></div><div className="rounded-xl border border-white bg-white/80 p-4"><p className="text-xs text-slate-500">Successful</p><p className="mt-1 text-2xl font-bold text-emerald-700">{summary.referral.successful}</p></div><div className="rounded-xl border border-white bg-white/80 p-4"><p className="text-xs text-slate-500">Total rewards</p><p className="mt-1 text-2xl font-bold text-violet-700">{walletMoney(summary.referral.earned)}</p></div></div><div className="mt-5 rounded-xl border border-violet-100 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Your referral link</p>{summary.referral.code ? <div className="mt-2 flex flex-wrap items-center justify-between gap-3"><code className="min-w-0 break-all text-sm font-semibold text-slate-800">{window.location.origin}/register?ref={summary.referral.code}</code><Button onClick={() => void copyReferral()} className="rounded-xl bg-violet-600 text-white hover:bg-violet-700"><Copy className="mr-2 size-4" /> Copy link</Button></div> : <p className="mt-2 text-sm text-slate-500">A referral code has not been assigned to this account.</p>}</div></CardContent></Card>
      <Card className="rounded-2xl border-slate-200/80"><CardHeader><PanelTitle eyebrow="Rewards" title="Earnings breakdown" description="Approved funds are moved to your withdrawable balance when you request a transfer." /></CardHeader><CardContent className="space-y-3"><div className="flex flex-wrap justify-between gap-2 rounded-xl bg-violet-50 p-3 text-sm"><span>Available to transfer</span><strong>{walletMoney(summary.referral.available)}</strong></div><div className="flex flex-wrap justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm"><span>Pending admin review</span><strong>{walletMoney(summary.referral.pending)}</strong></div><div className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm"><span>Already transferred</span><strong>{walletMoney(summary.referral.transferred)}</strong></div><div className="space-y-2 pt-2"><Label htmlFor="transfer-amount">Transfer amount ({summary.displayCurrency})</Label><Input id="transfer-amount" type="number" min="1" step={summary.displayCurrency === "USD" ? "0.01" : "1"} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className="w-full rounded-xl" /><Input aria-label="Wallet PIN" type="password" inputMode="numeric" maxLength={4} value={actionPin} onChange={(e) => setActionPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Wallet PIN" className="w-full rounded-xl" /><Button className="w-full rounded-xl" disabled={busy || !amount || n(amount) <= 0 || actionPin.length !== 4 || n(amount) * 100 > summary.referral.available} onClick={() => void transferReferral()}><ArrowDownToLine className="mr-2 size-4" /> Transfer referral earnings</Button></div></CardContent></Card></div>}

    {tab === "security" && <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]"><Card className="rounded-2xl border-emerald-200 bg-emerald-50/70"><CardContent className="p-5"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-emerald-100 text-emerald-700"><ShieldCheck className="size-5" /></span><div><p className="font-bold text-slate-900">Wallet protected</p><p className="text-xs text-slate-600">PIN required for sensitive actions</p></div></div><ul className="mt-5 space-y-3 text-sm text-slate-700"><li className="flex gap-2"><Check className="size-4 shrink-0 text-emerald-700" /> Salted scrypt PIN verifier, never plaintext</li><li className="flex gap-2"><Check className="size-4 shrink-0 text-emerald-700" /> Secure, HTTP-only unlock cookie, expires after 10 minutes</li><li className="flex gap-2"><Check className="size-4 shrink-0 text-emerald-700" /> PIN attempts lock for 15 minutes after five failures</li><li className="flex gap-2"><Check className="size-4 shrink-0 text-emerald-700" /> Account password confirmation required to reset PIN</li></ul><Button variant="outline" className="mt-5 w-full rounded-xl" onClick={() => void run(() => walletApi("/api/wallet/pin/lock"), "Wallet locked.", false).then(() => { setWalletStatus({ hasPin: true, unlocked: false }); setPinMode("verify"); })}><LockKeyhole className="mr-2 size-4" /> Lock wallet now</Button></CardContent></Card>
      <Card className="rounded-2xl border-slate-200/80"><CardHeader><PanelTitle eyebrow="PIN management" title="Change your PIN" description="Enter your current PIN and choose a new four-digit code." /></CardHeader><CardContent className="space-y-3"><div className="space-y-2"><Label htmlFor="current-pin">Current PIN</Label><Input id="current-pin" type="password" inputMode="numeric" maxLength={4} value={securityCurrentPin} onChange={(e) => setSecurityCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="rounded-xl" /></div><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="new-pin">New PIN</Label><Input id="new-pin" type="password" inputMode="numeric" maxLength={4} value={securityNewPin} onChange={(e) => setSecurityNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="rounded-xl" /></div><div className="space-y-2"><Label htmlFor="confirm-new-pin">Confirm new PIN</Label><Input id="confirm-new-pin" type="password" inputMode="numeric" maxLength={4} value={securityConfirmPin} onChange={(e) => setSecurityConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="rounded-xl" /></div></div><Button className="mt-2 w-full rounded-xl" disabled={busy || securityCurrentPin.length !== 4 || securityNewPin.length !== 4 || securityConfirmPin.length !== 4} onClick={() => void changePin()}>Update wallet PIN</Button></CardContent></Card></div>}

    {tab === "admin" && admin && adminSettings && <div className="space-y-5"><div className="grid gap-3 sm:grid-cols-3"><Metric label="Pending rewards" value={money(admin.metrics.pendingRewardsKobo)} detail="Awaiting review" icon={Sparkles} tint="bg-violet-100 text-violet-700" /><Metric label="Payout requests" value={money(admin.metrics.outstandingWithdrawalsKobo)} detail="Reserved / in progress" icon={Banknote} tint="bg-orange-100 text-orange-700" /><Metric label="Withdrawable liability" value={money(admin.metrics.withdrawableLiabilityKobo)} detail="Across all wallets" icon={ShieldCheck} tint="bg-emerald-100 text-emerald-700" /></div><Card className="rounded-2xl border-slate-200/80"><CardHeader><PanelTitle eyebrow="Controls" title="Wallet policy" description="Withdrawal availability starts disabled. Changes are audited and take effect immediately." /></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><div className="space-y-2"><Label>Minimum payout (₦)</Label><Input type="number" min="0" value={Math.round(n(adminSettings.minimum_amount_kobo) / 100)} onChange={(e) => setAdminSettings({ ...adminSettings, minimum_amount_kobo: n(e.target.value) * 100 })} className="rounded-xl" /></div><div className="space-y-2"><Label>Fixed payout fee (₦)</Label><Input type="number" min="0" value={Math.round(n(adminSettings.fixed_fee_kobo) / 100)} onChange={(e) => setAdminSettings({ ...adminSettings, fixed_fee_kobo: n(e.target.value) * 100 })} className="rounded-xl" /></div><div className="space-y-2"><Label>Fee rate (basis points)</Label><Input type="number" min="0" max="10000" value={adminSettings.fee_basis_points} onChange={(e) => setAdminSettings({ ...adminSettings, fee_basis_points: n(e.target.value) })} className="rounded-xl" /></div><div className="space-y-2"><Label>Commission rate (%)</Label><Input type="number" min="0" max="100" step="0.1" value={adminSettings.commission_basis_points / 100} onChange={(e) => setAdminSettings({ ...adminSettings, commission_basis_points: Math.round(n(e.target.value) * 100) })} className="rounded-xl" /></div><label className="flex items-center gap-3 rounded-xl border p-3 text-sm"><input type="checkbox" checked={adminSettings.recurring_commissions_enabled} onChange={(e) => setAdminSettings({ ...adminSettings, recurring_commissions_enabled: e.target.checked })} className="size-4 accent-orange-500" /> Include recurring subscription payments</label><label className="flex items-center gap-3 rounded-xl border p-3 text-sm"><input type="checkbox" checked={adminSettings.withdrawals_enabled} onChange={(e) => setAdminSettings({ ...adminSettings, withdrawals_enabled: e.target.checked })} className="size-4 accent-orange-500" /> Enable new withdrawal requests</label><div className="sm:col-span-2 xl:col-span-3"><Button onClick={() => void saveAdminSettings()} disabled={busy} className="rounded-xl">Save audited settings</Button></div></CardContent></Card>
      <div className="grid gap-5 xl:grid-cols-2"><Card className="rounded-2xl border-slate-200/80"><CardHeader><CardTitle className="text-base">Referral rewards to review</CardTitle><CardDescription>Each verified subscription reference can be rewarded once.</CardDescription></CardHeader><CardContent className="space-y-2">{admin.rewards.filter((reward) => reward.status === "pending").length ? admin.rewards.filter((reward) => reward.status === "pending").map((reward) => <div key={reward.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold">{money(reward.amount_kobo)} · {reward.commission_basis_points / 100}%</p><p className="mt-1 text-xs text-slate-500">Referrer {reward.referrer_user_id.slice(0, 8)}… · Payment {reward.payment_reference}</p><p className="mt-1 text-xs text-slate-500">{reward.recurring_charge ? "Recurring charge" : "First qualifying charge"} · {new Date(reward.created_at).toLocaleDateString()}</p></div><div className="flex gap-2"><Button size="sm" className="rounded-lg" disabled={busy} onClick={() => void reviewReward(reward.id, "approve")}>Approve</Button><Button size="sm" variant="outline" className="rounded-lg text-rose-700" disabled={busy} onClick={() => void reviewReward(reward.id, "reject")}>Reject</Button></div></div></div>) : <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No pending rewards to review.</p>}</CardContent></Card>
      <Card className="rounded-2xl border-slate-200/80"><CardHeader><CardTitle className="text-base">Withdrawal approvals</CardTitle><CardDescription>Review reserves or restores funds; Paystack payout is a separate confirmed action.</CardDescription></CardHeader><CardContent className="space-y-2">{admin.withdrawals.filter((row) => row.status === "requested").length ? admin.withdrawals.filter((row) => row.status === "requested").map((row) => <div key={row.id} className="rounded-xl border p-3"><p className="text-sm font-semibold">{money(row.requested_kobo)} → {money(row.net_kobo)}</p><p className="mt-1 text-xs text-slate-500">{row.bank_name} · {row.account_name} ···· {row.account_last4}</p><p className="mt-1 text-xs text-slate-500">User {row.user_id.slice(0, 8)}… · {new Date(row.created_at).toLocaleString()}</p><div className="mt-3 flex gap-2"><Button size="sm" className="rounded-lg" disabled={busy} onClick={() => void reviewWithdrawal(row.id, "approve")}>Approve</Button><Button size="sm" variant="outline" className="rounded-lg text-rose-700" disabled={busy} onClick={() => void reviewWithdrawal(row.id, "reject")}>Reject &amp; restore</Button></div></div>) : <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No withdrawal requests need review.</p>}
        {admin.withdrawals.filter((row) => row.status === "approved").map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"><div><p className="text-sm font-semibold">Approved · {money(row.net_kobo)}</p><p className="text-xs text-slate-500">{row.bank_name} ···· {row.account_last4}</p></div><Button size="sm" className="rounded-lg bg-orange-500 text-white hover:bg-orange-600" disabled={busy || !admin.settings.withdrawals_enabled} onClick={() => { if (window.confirm(`Send ${money(row.net_kobo)} to ${row.bank_name} account ending ${row.account_last4}? This starts a real Paystack payout.`)) void run(() => walletApi("/api/wallet/admin/payout", { withdrawalId: row.id }), "Paystack payout started; waiting for a signed webhook."); }}>Send payout…</Button></div>)}
      </CardContent></Card></div><WalletAdminRiskPanels data={admin} busy={busy} formatMoney={money} onWriteOff={writeOffCase} onFinalizePayout={finalizePayout} /></div>}

    <div className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500"><CircleHelp className="mt-0.5 size-4 shrink-0 text-orange-600" /><p>Pending referral rewards are not withdrawable. International bank withdrawals are unavailable; your USD balance and earnings remain recorded in USD. For help with your account, use the Help button in the bottom-left.</p></div>
  </div>;
}
