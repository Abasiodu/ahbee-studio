import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Clock3, WalletCards } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Transaction = {
  id: string;
  kind: string;
  amount_kobo: number;
  status: "success" | "pending" | "failed";
  description: string;
  created_at: string;
};

function formatNaira(kobo: number) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(kobo) / 100);
}

function statusLabel(status: Transaction["status"]) {
  return status === "success" ? "Successful" : status === "failed" ? "Failed" : "Pending";
}

function paymentMethod(kind: string) {
  return kind === "funding" ? "Paystack" : kind === "subscription" ? "Wallet balance" : "Wallet";
}

export default function WalletTransactionHistoryPage() {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void supabase.from("wallet_transactions")
      .select("id,kind,amount_kobo,status,description,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) setError("Could not load your transaction history. Please try again.");
        else setTransactions((data || []) as Transaction[]);
        setLoading(false);
      });
    return () => { active = false; };
  }, [user?.id]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon" aria-label="Back to wallet">
            <Link to="/dashboard#wallet"><ArrowLeft className="size-4" /></Link>
          </Button>
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold"><Clock3 className="size-5 text-orange-500" /> Transaction History</h1>
            <p className="text-sm text-muted-foreground">Wallet deposits and payments from your wallet</p>
          </div>
        </div>
        <Button asChild variant="outline"><Link to="/dashboard#wallet"><WalletCards className="mr-2 size-4" /> Wallet</Link></Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg">All transactions</CardTitle></CardHeader>
        <CardContent>
          {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading transactions…</p> : error ? <p role="alert" className="py-8 text-center text-sm text-destructive">{error}</p> : transactions.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No transactions yet.</p> : (
            <div className="divide-y rounded-xl border">
              {transactions.map((transaction) => (
                <div key={transaction.id} className="grid gap-2 px-4 py-4 text-sm sm:grid-cols-[minmax(0,1.5fr)_auto_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="font-semibold">{transaction.kind === "funding" ? "Wallet deposit" : transaction.kind === "subscription" ? "Subscription payment" : "Wallet transaction"}</p>
                    <p className="truncate text-muted-foreground">{transaction.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{new Date(transaction.created_at).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:block sm:text-right">
                    <p className={transaction.kind === "subscription" ? "font-semibold text-rose-600" : "font-semibold text-emerald-700"}>{transaction.kind === "subscription" ? "−" : "+"}{formatNaira(transaction.amount_kobo)}</p>
                    <p className="text-xs text-muted-foreground">{paymentMethod(transaction.kind)}</p>
                  </div>
                  <Badge className="w-fit" variant={transaction.status === "success" ? "default" : transaction.status === "failed" ? "destructive" : "secondary"}>{statusLabel(transaction.status)}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
