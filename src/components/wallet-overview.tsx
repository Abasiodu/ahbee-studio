import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownToLine, ArrowUpRight, History, WalletCards } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase, getFreshAccessToken } from "@/lib/supabase";
import { isChatAdmin } from "@/lib/chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";

const PLAN_AMOUNTS = { growth: 7500, business_pro: 15000 } as const;

function naira(kobo: number) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(kobo / 100);
}

async function walletRequest(path: string, payload: Record<string, unknown>) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error("Your session expired. Sign in and try again.");
  const response = await fetch(path, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.statusMessage || result.message || "The request could not be completed.");
  return result;
}

export function WalletOverview() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [balance, setBalance] = useState(0);
  const [amount, setAmount] = useState("");
  const [plan, setPlan] = useState<"growth" | "business_pro">("growth");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [adminTransactions, setAdminTransactions] = useState<Array<{ user_id: string; reference: string; amount_kobo: number; status: string; created_at: string }>>([]);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const walletResult = await supabase.from("wallets").select("balance_kobo").eq("user_id", user.id).maybeSingle();
    if (walletResult.error) {
      toast({ title: "Wallet unavailable", description: "Could not load your wallet. Please try again.", variant: "destructive" });
    } else {
      setBalance(Number(walletResult.data?.balance_kobo || 0));
    }
    setLoading(false);
  }, [user?.id, toast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let active = true;
    void isChatAdmin().then(async (admin) => {
      if (!admin || !active) return;
      const token = await getFreshAccessToken();
      if (!token) return;
      const response = await fetch("/api/wallet/admin-transactions", { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) return;
      const result = await response.json();
      if (active) setAdminTransactions(result.transactions || []);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const fund = async () => {
    const amountNaira = Number(amount);
    if (!Number.isSafeInteger(amountNaira) || amountNaira < 1000 || amountNaira > 1000000) {
      toast({ title: "Enter an amount from ₦1,000 to ₦1,000,000", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const result = await walletRequest("/api/wallet/fund", { amountNaira });
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      toast({ title: "Could not start funding", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally { setBusy(false); }
  };

  const subscribe = async () => {
    setBusy(true);
    try {
      await walletRequest("/api/wallet/subscribe", { plan });
      toast({ title: "Subscription paid from wallet", description: "Your plan is now active." });
      await load();
    } catch (error) {
      toast({ title: "Wallet payment not completed", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally { setBusy(false); }
  };

  return (
    <Card id="wallet" className="overflow-hidden border-orange-500/20">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><WalletCards className="size-5 text-orange-500" /> Wallet</CardTitle>
          <CardDescription>Your balance and funding</CardDescription>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge variant="outline">NGN</Badge>
          <Button asChild size="sm" variant="outline">
            <Link to="/wallet/transactions"><History className="mr-2 size-4" /> Transaction History</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-2xl bg-orange-500/10 p-4">
          <p className="text-sm text-muted-foreground">Available balance</p>
          <p className="mt-1 text-3xl font-bold text-foreground">{loading ? "Loading…" : naira(balance)}</p>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border p-4">
            <h3 className="flex items-center gap-2 font-semibold"><ArrowDownToLine className="size-4 text-orange-500" /> Fund wallet</h3>
            <Label htmlFor="wallet-fund-amount">Amount in naira</Label>
            <div className="flex gap-2"><Input id="wallet-fund-amount" type="number" min="1000" max="1000000" step="1" inputMode="numeric" placeholder="Minimum ₦1,000" value={amount} onChange={(event) => setAmount(event.target.value)} /><Button onClick={() => void fund()} disabled={busy}>Continue</Button></div>
          </div>
          <div className="space-y-3 rounded-xl border p-4">
            <h3 className="flex items-center gap-2 font-semibold"><ArrowUpRight className="size-4 text-orange-500" /> Pay subscription</h3>
            <Label htmlFor="wallet-plan">Plan</Label>
            <Select value={plan} onValueChange={(value) => setPlan(value as "growth" | "business_pro")}>
              <SelectTrigger id="wallet-plan"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="growth">Growth · {naira(PLAN_AMOUNTS.growth * 100)} / month</SelectItem><SelectItem value="business_pro">Business Pro · {naira(PLAN_AMOUNTS.business_pro * 100)} / month</SelectItem></SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{naira(PLAN_AMOUNTS[plan] * 100)} will be deducted only if the wallet has enough funds. Paystack checkout remains available as another option.</p>
            <Button variant="outline" className="w-full" disabled={busy || loading} onClick={() => void subscribe()}>Pay {naira(PLAN_AMOUNTS[plan] * 100)} from wallet</Button>
          </div>
        </div>
        {adminTransactions.length > 0 && <div className="rounded-xl border border-orange-500/30 p-4">
          <h3 className="mb-3 font-semibold">Admin payment review</h3>
          <div className="divide-y">{adminTransactions.map((transaction) => <div key={transaction.reference} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><div><p className="font-medium">{transaction.status} · {naira(Number(transaction.amount_kobo))}</p><p className="text-xs text-muted-foreground">User {transaction.user_id} · {transaction.reference}</p></div><p className="text-xs text-muted-foreground">{new Date(transaction.created_at).toLocaleString()}</p></div>)}</div>
        </div>}
      </CardContent>
    </Card>
  );
}
