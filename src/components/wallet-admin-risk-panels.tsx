import { useState } from "react";
import { AlertTriangle, ClipboardCheck, Clock3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";

export type WalletRiskData = {
  openDisputes: Array<{ subject_user_id: string; reference: string; details: { dispute_reference?: string }; created_at: string }>;
  reconciliationCases: Array<{ id: string; user_id: string; payment_reference: string; reversal_reference: string; original_liability_kobo: number; outstanding_kobo: number; created_at: string }>;
  withdrawals: Array<{ id: string; reference: string; requested_kobo: number; net_kobo: number; bank_name: string; account_last4: string; status: string; paystack_transfer_code?: string | null }>;
};
type PaystackCheck = {
  configured: boolean;
  mode: string;
  balance: Array<{ currency: string; balanceMinor: number }> | null;
  balanceError?: string | null;
  transferApiAccess: boolean;
  transferApiError?: string | null;
  error?: string;
};

export function WalletAdminRiskPanels({ data, busy, formatMoney, onWriteOff, onFinalizePayout }: {
  data: WalletRiskData;
  busy: boolean;
  formatMoney: (value: number, currency?: string) => string;
  onWriteOff: (caseId: string, note: string) => Promise<void>;
  onFinalizePayout: (withdrawalId: string) => void;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [paystackCheck, setPaystackCheck] = useState<PaystackCheck | null>(null);
  const [checkingPaystack, setCheckingPaystack] = useState(false);
  const [paystackCheckError, setPaystackCheckError] = useState("");
  const inFlight = data.withdrawals.filter((row) => row.status === "processing" || row.status === "pending");

  const checkPaystack = async () => {
    setCheckingPaystack(true);
    setPaystackCheckError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Sign in again before checking Paystack.");
      const response = await fetch("/api/wallet/admin/paystack-status", { headers: { Authorization: `Bearer ${session.access_token}` } });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.statusMessage || result.message || "Could not check Paystack status.");
      setPaystackCheck(result as PaystackCheck);
    } catch (error) {
      setPaystackCheckError(error instanceof Error ? error.message : "Could not check Paystack status.");
    } finally {
      setCheckingPaystack(false);
    }
  };

  return <div className="grid gap-5 xl:grid-cols-3">
    <Card className="rounded-2xl border-amber-200 bg-amber-50/50">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="size-4 text-amber-700" /> Open payment disputes</CardTitle><CardDescription>Referral transfers and withdrawals remain held until a signed Paystack resolution arrives.</CardDescription></CardHeader>
      <CardContent className="space-y-2">{data.openDisputes.length ? data.openDisputes.map((item, index) => <div key={`${item.details?.dispute_reference}-${index}`} className="rounded-xl border border-amber-200 bg-white p-3"><p className="text-sm font-semibold">Dispute {item.details?.dispute_reference || "Reference unavailable"}</p><p className="mt-1 text-xs text-slate-500">Payment {item.reference} · referrer {item.subject_user_id.slice(0, 8)}…</p><p className="mt-1 text-xs text-slate-500">Opened {new Date(item.created_at).toLocaleString()}</p></div>) : <p className="rounded-xl bg-white p-5 text-sm text-slate-500">No open referral disputes.</p>}</CardContent>
    </Card>
    <Card className="rounded-2xl border-slate-200/80">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ClipboardCheck className="size-4 text-orange-600" /> Referral reconciliation cases</CardTitle><CardDescription>Write-offs require a detailed note and are permanently audited.</CardDescription></CardHeader>
      <CardContent className="space-y-3">{data.reconciliationCases.length ? data.reconciliationCases.map((item) => <div key={item.id} className="space-y-2 rounded-xl border p-3"><div><p className="text-sm font-semibold">Open liability · {formatMoney(item.outstanding_kobo)}</p><p className="mt-1 text-xs text-slate-500">Payment {item.payment_reference} · reversal {item.reversal_reference}</p><p className="mt-1 text-xs text-slate-500">User {item.user_id.slice(0, 8)}… · original {formatMoney(item.original_liability_kobo)}</p></div><Input value={notes[item.id] || ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Detailed write-off rationale (12+ characters)" className="rounded-xl" /><Button size="sm" variant="outline" className="rounded-lg" disabled={busy || (notes[item.id] || "").trim().length < 12} onClick={() => void onWriteOff(item.id, notes[item.id] || "")}>Write off liability</Button></div>) : <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No open reconciliation cases.</p>}</CardContent>
    </Card>
    <Card className="rounded-2xl border-slate-200/80">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Clock3 className="size-4 text-sky-700" /> Payouts in flight</CardTitle><CardDescription>Transfers finalize only after Paystack's signed event is received.</CardDescription></CardHeader>
      <CardContent className="space-y-2">{inFlight.length ? inFlight.map((row) => <div key={row.id} className="rounded-xl border p-3"><p className="text-sm font-semibold">{formatMoney(row.net_kobo)} · {row.status}</p><p className="mt-1 text-xs text-slate-500">{row.bank_name} ···· {row.account_last4}</p><p className="mt-1 break-all text-[11px] text-slate-500">{row.reference}</p>{row.status === "processing" && row.paystack_transfer_code && <Button size="sm" variant="outline" className="mt-2 rounded-lg" disabled={busy} onClick={() => onFinalizePayout(row.id)}>Enter Paystack transfer OTP</Button>}</div>) : <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No payout is currently processing.</p>}</CardContent>
    </Card>
    <Card className="rounded-2xl border-slate-200/80 xl:col-span-3">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">Paystack transfer diagnostics</CardTitle><CardDescription>Read-only check of server key mode, Paystack balance, and transfer API access. No transfer is created.</CardDescription></div><Button variant="outline" className="rounded-xl" disabled={checkingPaystack} onClick={() => void checkPaystack()}><RefreshCw className={`mr-2 size-4 ${checkingPaystack ? "animate-spin" : ""}`} />Check Paystack</Button></CardHeader>
      <CardContent>{paystackCheckError && <p role="alert" className="text-sm text-rose-700">{paystackCheckError}</p>}{paystackCheck && <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Server credentials</p><p className="mt-1 text-sm font-semibold">{paystackCheck.configured ? `${paystackCheck.mode} mode` : "Not configured"}</p>{paystackCheck.error && <p className="mt-1 text-xs text-rose-700">{paystackCheck.error}</p>}</div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Paystack balance</p>{paystackCheck.balance?.length ? paystackCheck.balance.map((balance) => <p key={balance.currency} className="mt-1 text-sm font-semibold">{balance.currency} · {formatMoney(balance.balanceMinor, balance.currency)}</p>) : <p className="mt-1 text-xs text-rose-700">{paystackCheck.balanceError || "No balance returned."}</p>}</div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Transfer API</p><p className={`mt-1 text-sm font-semibold ${paystackCheck.transferApiAccess ? "text-emerald-700" : "text-rose-700"}`}>{paystackCheck.transferApiAccess ? "Accessible" : "Unavailable"}</p>{paystackCheck.transferApiError && <p className="mt-1 text-xs text-rose-700">{paystackCheck.transferApiError}</p>}</div></div>}</CardContent>
    </Card>
  </div>;
}
