import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFreshAccessToken } from "@/lib/supabase";

type BankDetails = { bank_name: string; account_name: string; account_number: string; updated_at: string };

export function AdminAffiliatePayoutDetails({ userId }: { userId: string }) {
  const [details, setDetails] = useState<BankDetails | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reveal = async () => {
    setBusy(true); setError("");
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error("Your session expired. Sign in again.");
      const response = await fetch(`/api/admin/affiliates/payout-details?userId=${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.statusMessage || result.message || "Could not load private payout details.");
      setDetails(result.bankDetails);
      setLoaded(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load private payout details."); }
    finally { setBusy(false); }
  };

  return <section className="mt-4 rounded-xl border border-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">Private payout account</p><p className="text-xs text-muted-foreground">Shown only after a verified administrator explicitly reveals it.</p></div>{!loaded && <Button size="sm" variant="outline" disabled={busy} onClick={() => void reveal()}><Eye className="mr-1 size-4" />Reveal bank details</Button>}</div>{loaded && (details ? <div className="mt-3 space-y-1 break-words text-sm"><p>{details.bank_name}</p><p>{details.account_name}</p><p className="font-mono">{details.account_number}</p><p className="text-xs text-muted-foreground">Updated {new Date(details.updated_at).toLocaleString()}</p></div> : <p className="mt-3 text-sm text-muted-foreground">No payout account has been saved.</p>)}{error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}</section>;
}
