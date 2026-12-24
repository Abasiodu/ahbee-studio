import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";

export function WalletSummary() {
  const { user } = useAuth();
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    void supabase.from("wallets").select("balance_kobo").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => setBalance(data?.balance_kobo ?? 0));
  }, [user?.id]);
  return <Link to="/wallet" className="block"><Card className="border-orange-500/20 transition-colors hover:border-orange-500/50"><CardContent className="flex items-center justify-between gap-4 p-5"><div className="flex items-center gap-3"><span className="rounded-xl bg-orange-500/10 p-3 text-orange-600"><Wallet className="h-5 w-5"/></span><div><p className="text-sm text-muted-foreground">Wallet balance</p><p className="text-xl font-bold">{balance === null ? "Loading…" : `₦${(balance / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`}</p></div></div><span className="inline-flex items-center gap-1 text-sm font-medium text-orange-600">Open wallet <ArrowRight className="h-4 w-4"/></span></CardContent></Card></Link>;
}
