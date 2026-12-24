import { useCallback, useEffect, useState } from "react";
import { Wallet as WalletIcon, ArrowDownLeft, ArrowUpRight, Copy, RefreshCw, CreditCard } from "lucide-react";
import { supabase, getFreshAccessToken } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";

type Transaction = { id: string; reference: string; kind: string; amount_kobo: number; status: string; description: string; created_at: string };

export default function WalletPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const [wallet, history] = await Promise.all([
      supabase.from("wallets").select("balance_kobo").eq("user_id", user.id).maybeSingle(),
      supabase.from("wallet_transactions").select("id,reference,kind,amount_kobo,status,description,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
    ]);
    setBalance(wallet.data?.balance_kobo ?? 0);
    setTransactions((history.data ?? []) as Transaction[]);
    setLoading(false);
  }, [user?.id]);
  useEffect(() => { void load(); }, [load]);
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); toast({ title: "Account number copied" }); };
  const post = async (path: string, body: Record<string, unknown>) => {
    const run = async (refresh: boolean) => {
      const token = await getFreshAccessToken(refresh);
      return fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    };
    let response = await run(false);
    if (response.status === 401) response = await run(true);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.statusMessage || data.message || "Payment could not be processed.");
    return data;
  };
  const fund = async () => {
    const amountNaira = Number(amount);
    if (!Number.isSafeInteger(amountNaira) || amountNaira < 100 || amountNaira > 1000000) { toast({ title: "Invalid amount", description: "Enter a whole-naira amount from ₦100 to ₦1,000,000.", variant: "destructive" }); return; }
    setBusy(true);
    try { const data = await post("/api/wallet/fund", { amountNaira }); window.location.assign(data.authorizationUrl); }
    catch (error) { toast({ title: "Could not start funding", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const subscribe = async (plan: "growth" | "business_pro") => {
    setBusy(true);
    try { await post("/api/wallet/subscription", { plan }); await load(); toast({ title: "Subscription paid from wallet", description: "Your plan has been updated." }); }
    catch (error) { toast({ title: "Wallet payment failed", description: error instanceof Error ? error.message : "Try funding your wallet or use Paystack.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <div className="mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="flex items-center gap-2 text-2xl font-bold"><WalletIcon className="h-6 w-6 text-orange-500"/>Wallet</h1><p className="text-muted-foreground">Your balance and transaction history</p></div><Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}/>Refresh</Button></header>
    <Card className="overflow-hidden border-orange-500/20 bg-orange-500/[0.04]"><CardContent className="flex flex-wrap items-end justify-between gap-4 p-6"><div><p className="text-sm text-muted-foreground">Available balance</p><p className="mt-1 text-3xl font-bold">₦{(balance / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</p></div><span className="rounded-xl bg-orange-500/10 p-3 text-orange-600"><WalletIcon className="h-7 w-7"/></span></CardContent></Card>
    <Card><CardHeader><CardTitle>Fund wallet</CardTitle></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">Pay securely through Paystack. Balance is credited only after server-side Paystack verification and webhook reconciliation. Bank transfers to these business details are not auto-reconciled.</p><div className="grid gap-3 rounded-xl border bg-muted/30 p-4 sm:grid-cols-3"><div><p className="text-xs text-muted-foreground">Account name</p><p className="font-semibold">Ahbee Agency Limited</p></div><div><p className="text-xs text-muted-foreground">Bank</p><p className="font-semibold">Titan Bank</p></div><div><p className="text-xs text-muted-foreground">Account number</p><div className="flex items-center gap-2"><p className="font-semibold">0000761355</p><Button variant="ghost" size="icon" onClick={() => void copy("0000761355")} aria-label="Copy account number"><Copy className="h-4 w-4"/></Button></div></div></div><div className="flex flex-col gap-2 sm:flex-row"><Input type="number" min="100" max="1000000" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount in naira" aria-label="Funding amount in naira"/><Button onClick={() => void fund()} disabled={busy || !amount}><CreditCard className="mr-2 h-4 w-4"/>Continue with Paystack</Button></div></CardContent></Card>
    <Card><CardHeader><CardTitle>Pay for a subscription</CardTitle></CardHeader><CardContent className="flex flex-wrap gap-3"><Button variant="outline" disabled={busy} onClick={() => void subscribe("growth")}>Pay ₦7,500 for Growth</Button><Button variant="outline" disabled={busy} onClick={() => void subscribe("business_pro")}>Pay ₦15,000 for Business Pro</Button><p className="basis-full text-xs text-muted-foreground">A wallet payment renews the plan for one month. Insufficient balance is rejected without a deduction.</p></CardContent></Card>
    <Card><CardHeader><CardTitle>Transactions</CardTitle></CardHeader><CardContent>{loading ? <p className="py-8 text-center text-muted-foreground">Loading transactions…</p> : transactions.length === 0 ? <p className="py-8 text-center text-muted-foreground">No wallet transactions yet.</p> : <div className="divide-y">{transactions.map((tx) => <div key={tx.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="flex min-w-0 items-center gap-3"><span className="rounded-full bg-muted p-2">{tx.kind === "funding" ? <ArrowDownLeft className="h-4 w-4 text-emerald-600"/> : <ArrowUpRight className="h-4 w-4 text-orange-600"/>}</span><div className="min-w-0"><p className="truncate font-medium">{tx.description}</p><p className="text-xs text-muted-foreground">{new Date(tx.created_at).toLocaleString()}</p></div></div><div className="flex items-center gap-3"><Badge variant={tx.status === "success" ? "default" : tx.status === "failed" ? "destructive" : "secondary"}>{tx.status}</Badge><span className="font-semibold">{tx.kind === "funding" ? "+" : "−"}₦{(tx.amount_kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</span></div></div>)}</div>}</CardContent></Card>
  </div>;
}
