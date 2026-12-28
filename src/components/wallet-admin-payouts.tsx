import { useState } from "react";
import { Eye, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFreshAccessToken } from "@/lib/supabase";

type Payout = { id: string; user_id: string; affiliate_name: string; available_earnings_kobo: number; requested_kobo: number; status: string; created_at: string; transfer_reference: string | null; bank_name: string; account_name: string; account_last4: string };
type PrivateDetails = { bank_name: string; account_name: string; account_number: string };

async function adminRequest<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const token = await getFreshAccessToken();
  if (!token) throw new Error("Your session expired. Sign in again.");
  const response = await fetch(path, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.statusMessage || result.message || "Could not update payout.");
  return result as T;
}

const naira = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(kobo / 100);

export function WalletAdminPayouts({ payouts, busy, onUpdated }: { payouts: Payout[]; busy: boolean; onUpdated: () => Promise<void> }) {
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [details, setDetails] = useState<Record<string, PrivateDetails>>({});
  const [loadingId, setLoadingId] = useState("");
  const [error, setError] = useState("");

  const action = async (row: Payout, decision: "approve" | "reject" | "paid") => {
    if (decision === "paid" && !window.confirm(`Confirm that the external bank transfer of ${naira(row.requested_kobo)} for ${row.affiliate_name} has completed. This will permanently mark the payout as paid.`)) return;
    setError(""); setLoadingId(row.id);
    try {
      await adminRequest("/api/wallet/admin/withdrawal", { withdrawalId: row.id, decision, ...(decision === "paid" ? { transferReference: refs[row.id]?.trim() } : {}) });
      await onUpdated();
      if (decision === "paid") setRefs((current) => ({ ...current, [row.id]: "" }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update payout."); }
    finally { setLoadingId(""); }
  };

  const showDetails = async (row: Payout) => {
    setError(""); setLoadingId(row.id);
    try {
      const result = await adminRequest<{ bankDetails: PrivateDetails }>(`/api/wallet/admin/withdrawal-details?withdrawalId=${encodeURIComponent(row.id)}`);
      setDetails((current) => ({ ...current, [row.id]: result.bankDetails }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load private bank details."); }
    finally { setLoadingId(""); }
  };

  return <div className="space-y-3">{error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {payouts.length ? payouts.map((row) => <article key={row.id} className="min-w-0 rounded-xl border border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div><p className="text-xs text-muted-foreground">Affiliate name</p><p className="font-semibold">{row.affiliate_name}</p></div><div><p className="text-xs text-muted-foreground">Available earnings</p><p className="font-semibold">{naira(row.available_earnings_kobo)}</p></div><div><p className="text-xs text-muted-foreground">Requested amount</p><p className="font-semibold">{naira(row.requested_kobo)}</p></div><div><p className="text-xs text-muted-foreground">Request date · status</p><p className="font-semibold">{new Date(row.created_at).toLocaleString()} · <span className="capitalize">{row.status}</span></p></div></div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span className="text-muted-foreground">{row.bank_name} · {row.account_name} ···· {row.account_last4}</span><Button size="sm" variant="outline" disabled={loadingId === row.id} onClick={() => void showDetails(row)}><Eye className="mr-1 size-4" /> Reveal private bank details</Button></div>
      {details[row.id] && <div className="mt-3 rounded-lg bg-muted p-3 text-sm"><p>{details[row.id].bank_name}</p><p>{details[row.id].account_name}</p><p className="font-mono">{details[row.id].account_number}</p></div>}
      {row.transfer_reference && <p className="mt-2 break-all text-xs text-muted-foreground">Transfer reference: {row.transfer_reference}</p>}
      {row.status === "requested" && <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" disabled={busy || loadingId === row.id} onClick={() => void action(row, "approve")}>Approve for manual transfer</Button><Button size="sm" variant="outline" className="text-destructive" disabled={busy || loadingId === row.id} onClick={() => void action(row, "reject")}>Reject &amp; restore earnings</Button></div>}
      {row.status === "approved" && <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]"><div className="space-y-1"><Label htmlFor={`transfer-ref-${row.id}`}>Bank transfer reference</Label><Input id={`transfer-ref-${row.id}`} value={refs[row.id] || ""} onChange={(e) => setRefs((current) => ({ ...current, [row.id]: e.target.value }))} maxLength={180} placeholder="Enter the completed transfer reference" className="bg-background text-foreground placeholder:text-muted-foreground" /></div><Button className="self-end" disabled={busy || loadingId === row.id || (refs[row.id] || "").trim().length < 4} onClick={() => void action(row, "paid")}>{loadingId === row.id ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : null}Mark as paid</Button></div>}
    </article>) : <p className="rounded-xl bg-muted p-5 text-sm text-muted-foreground">No withdrawal requests yet.</p>}</div>;
}
