import { useState } from "react";
import { AlertTriangle, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export type WalletRiskData = {
  openDisputes: Array<{ subject_user_id: string; reference: string; details: { dispute_reference?: string }; created_at: string }>;
  reconciliationCases: Array<{ id: string; user_id: string; payment_reference: string; reversal_reference: string; original_liability_kobo: number; outstanding_kobo: number; created_at: string }>;
};

export function WalletAdminRiskPanels({ data, busy, formatMoney, onWriteOff }: {
  data: WalletRiskData;
  busy: boolean;
  formatMoney: (value: number, currency?: string) => string;
  onWriteOff: (caseId: string, note: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  return <div className="grid gap-5 xl:grid-cols-2">
    <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="size-4 text-amber-600" /> Open payment disputes</CardTitle><CardDescription>Referral withdrawals remain held until a verified dispute resolution arrives.</CardDescription></CardHeader><CardContent className="space-y-2">{data.openDisputes.length ? data.openDisputes.map((item, index) => <div key={`${item.details?.dispute_reference}-${index}`} className="rounded-xl border border-border bg-muted p-3"><p className="text-sm font-semibold">Dispute {item.details?.dispute_reference || "Reference unavailable"}</p><p className="mt-1 break-all text-xs text-muted-foreground">Payment {item.reference} · affiliate {item.subject_user_id.slice(0, 8)}…</p><p className="mt-1 text-xs text-muted-foreground">Opened {new Date(item.created_at).toLocaleString()}</p></div>) : <p className="rounded-xl bg-muted p-5 text-sm text-muted-foreground">No open referral disputes.</p>}</CardContent></Card>
    <Card className="border-border bg-card text-card-foreground"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><ClipboardCheck className="size-4 text-orange-600" /> Referral reconciliation</CardTitle><CardDescription>Write-offs require a detailed note and remain permanently audited.</CardDescription></CardHeader><CardContent className="space-y-3">{data.reconciliationCases.length ? data.reconciliationCases.map((item) => <div key={item.id} className="space-y-2 rounded-xl border border-border p-3"><div><p className="text-sm font-semibold">Open liability · {formatMoney(item.outstanding_kobo)}</p><p className="mt-1 break-all text-xs text-muted-foreground">Payment {item.payment_reference} · reversal {item.reversal_reference}</p><p className="mt-1 text-xs text-muted-foreground">Affiliate {item.user_id.slice(0, 8)}… · original {formatMoney(item.original_liability_kobo)}</p></div><Input value={notes[item.id] || ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Detailed write-off rationale (12+ characters)" className="bg-background text-foreground placeholder:text-muted-foreground" /><Button size="sm" variant="outline" disabled={busy || (notes[item.id] || "").trim().length < 12} onClick={() => void onWriteOff(item.id, notes[item.id] || "")}>Write off liability</Button></div>) : <p className="rounded-xl bg-muted p-5 text-sm text-muted-foreground">No open reconciliation cases.</p>}</CardContent></Card>
  </div>;
}
