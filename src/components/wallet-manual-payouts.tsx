import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Building2, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFreshAccessToken } from "@/lib/supabase";

type BankDetails = { bank_name: string; account_name: string; account_number: string; updated_at?: string };
type Withdrawal = { id: string; reference: string; requested_kobo: number; status: string; created_at: string; transfer_reference: string | null; bank_name: string; account_name: string; account_last4: string };

async function callApi<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const token = await getFreshAccessToken();
  if (!token) throw new Error("Your session expired. Please sign in again.");
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.statusMessage || data.message || "The request could not be completed.");
  return data as T;
}

const naira = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(kobo / 100);

export function WalletManualPayouts({ availableKobo }: { availableKobo: number }) {
  const [bank, setBank] = useState<BankDetails>({ bank_name: "", account_name: "", account_number: "" });
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [amount, setAmount] = useState("");
  const [pendingWithdrawalKey, setPendingWithdrawalKey] = useState<string | null>(() => sessionStorage.getItem("ahbee-affiliate-withdrawal-key"));
  const [pin, setPin] = useState("");
  const [bankPin, setBankPin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [bankResult, history] = await Promise.all([
      callApi<{ bankDetails: BankDetails | null }>("/api/wallet/bank-details"),
      callApi<{ withdrawals: Withdrawal[] }>("/api/wallet/withdrawals"),
    ]);
    if (bankResult.bankDetails) setBank(bankResult.bankDetails);
    setWithdrawals(history.withdrawals);
  }, []);
  useEffect(() => { void load().catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load payout information.")); }, [load]);

  const saveBank = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await callApi<{ bankDetails: BankDetails }>("/api/wallet/bank-details", { ...bank, pin: bankPin });
      setBank(result.bankDetails); setBankPin(""); setMessage("Private bank details saved securely.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save bank details."); }
    finally { setBusy(false); }
  };

  const request = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      const idempotencyKey = pendingWithdrawalKey || crypto.randomUUID();
      setPendingWithdrawalKey(idempotencyKey);
      sessionStorage.setItem("ahbee-affiliate-withdrawal-key", idempotencyKey);
      await callApi("/api/wallet/withdrawals", { amountNaira: Number(amount), pin, idempotencyKey });
      setAmount(""); setPin(""); setMessage("Withdrawal requested. Your earnings are reserved for administrator review.");
      await load();
      setPendingWithdrawalKey(null);
      sessionStorage.removeItem("ahbee-affiliate-withdrawal-key");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not request withdrawal."); }
    finally { setBusy(false); }
  };

  const cancel = async (withdrawalId: string) => {
    setBusy(true); setError(""); setMessage("");
    try {
      await callApi("/api/wallet/withdrawals/cancel", { withdrawalId });
      setMessage("Withdrawal cancelled and reserved earnings restored.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not cancel withdrawal."); }
    finally { setBusy(false); }
  };

  return <div className="grid min-w-0 gap-5 lg:grid-cols-2">
    <Card className="min-w-0 border-border bg-card text-card-foreground">
      <CardHeader><CardTitle className="flex items-center gap-2"><Building2 className="size-5 text-orange-500" /> Private payout account</CardTitle><CardDescription>Visible only to you and authorized administrators. No Paystack registration or verification is used.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2"><Label htmlFor="payout-bank">Bank name</Label><Input id="payout-bank" autoComplete="organization" value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} maxLength={120} className="bg-background text-foreground placeholder:text-muted-foreground" /></div>
        <div className="space-y-2"><Label htmlFor="payout-account-name">Account holder name</Label><Input id="payout-account-name" autoComplete="name" value={bank.account_name} onChange={(e) => setBank({ ...bank, account_name: e.target.value })} maxLength={120} className="bg-background text-foreground placeholder:text-muted-foreground" /></div>
        <div className="space-y-2"><Label htmlFor="payout-account-number">Account number</Label><Input id="payout-account-number" type="password" inputMode="numeric" autoComplete="off" value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value.replace(/\D/g, "").slice(0, 20) })} className="bg-background text-foreground placeholder:text-muted-foreground" />{bank.account_number.length >= 4 && <p className="text-xs text-muted-foreground">Ending in {bank.account_number.slice(-4)}</p>}</div>
        <div className="space-y-2"><Label htmlFor="payout-bank-pin">Confirm bank details with wallet PIN</Label><Input id="payout-bank-pin" type="password" inputMode="numeric" maxLength={4} value={bankPin} onChange={(e) => setBankPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="bg-background text-foreground placeholder:text-muted-foreground" /></div>
        <Button className="w-full" disabled={busy || bankPin.length !== 4 || !bank.bank_name || !bank.account_name || bank.account_number.length < 8} onClick={() => void saveBank()}>Save private payout details</Button>
        <p className="text-xs text-muted-foreground">Existing requests keep an immutable snapshot of the bank account provided when you submitted them.</p>
      </CardContent>
    </Card>
    <Card className="min-w-0 border-border bg-card text-card-foreground">
      <CardHeader><CardTitle>Request an earnings payout</CardTitle><CardDescription>Only approved referral earnings can be requested. Your amount is reserved immediately.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-xl bg-muted p-4"><p className="text-sm text-muted-foreground">Available referral earnings</p><p className="mt-1 text-2xl font-bold">{naira(availableKobo)}</p></div>
        <div className="space-y-2"><Label htmlFor="withdrawal-amount">Amount in naira</Label><Input id="withdrawal-amount" type="number" min="1" step="1" inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value); setPendingWithdrawalKey(null); sessionStorage.removeItem("ahbee-affiliate-withdrawal-key"); }} className="bg-background text-foreground placeholder:text-muted-foreground" /></div>
        <div className="space-y-2"><Label htmlFor="withdrawal-pin">Four-digit wallet PIN</Label><Input id="withdrawal-pin" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="bg-background text-foreground placeholder:text-muted-foreground" /></div>
        <Button className="w-full" disabled={busy || !amount || Number(amount) <= 0 || Number(amount) * 100 > availableKobo || pin.length !== 4 || !bank.account_number} onClick={() => void request()}><ArrowUpRight className="mr-2 size-4" /> Request withdrawal</Button>
        {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{message}</p>}
      </CardContent>
    </Card>
    <Card className="min-w-0 border-border bg-card text-card-foreground lg:col-span-2">
      <CardHeader><CardTitle className="flex items-center gap-2"><Clock3 className="size-5 text-orange-500" /> Withdrawal history</CardTitle><CardDescription>Requested, approved, rejected, cancelled and paid requests are retained here.</CardDescription></CardHeader>
      <CardContent className="space-y-2">{withdrawals.length ? withdrawals.map((row) => <div key={row.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold">{naira(row.requested_kobo)} · <span className="capitalize">{row.status}</span></p><p className="mt-1 break-all text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()} · {row.bank_name} ···· {row.account_last4}</p>{row.transfer_reference && <p className="mt-1 break-all text-xs text-muted-foreground">Transfer reference: {row.transfer_reference}</p>}</div><div className="flex items-center gap-2">{row.status === "paid" && <CheckCircle2 className="size-4 text-emerald-600" />}{row.status === "rejected" && <XCircle className="size-4 text-destructive" />}{row.status === "requested" && <Button size="sm" variant="outline" disabled={busy} onClick={() => void cancel(row.id)}>Cancel request</Button>}</div></div>) : <p className="rounded-xl bg-muted p-5 text-center text-sm text-muted-foreground">No withdrawal requests yet.</p>}</CardContent>
    </Card>
  </div>;
}
