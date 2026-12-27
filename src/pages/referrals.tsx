import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Gift } from "lucide-react";
import { Link } from "react-router-dom";
import { ModerationQueue } from "@/components/chat/ModerationQueue";
import { AdminPlatformOverview } from "@/components/admin-platform-overview";
import { supabase } from "@/lib/supabase";
import { referralLink } from "@/lib/links";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Code = { code: string; owner_id: string; label: string; active: boolean };
type Referral = { code: string; registered_at: string; confirmed: boolean; paid: boolean };
type Totals = { code: string; registrations: number; confirmed: number; paid: number };

const csvCell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[=+@\-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

export default function ReferralsPage() {
  const { user } = useAuth();
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const key = ["referrals", user?.id];
  const { data, isPending, isError } = useQuery({ queryKey: key, enabled: !!user, queryFn: async () => {
    const [admin, codes, report, totals] = await Promise.all([
      supabase.rpc("is_chat_admin_verified"), supabase.from("referral_codes").select("code,owner_id,label,active").order("code"),
      supabase.rpc("referral_report", { report_limit: 500 }), supabase.rpc("referral_totals"),
    ]);
    if (admin.error || codes.error || report.error || totals.error) throw new Error("Could not load affiliates");
    return { admin: admin.data === true, codes: codes.data as Code[], report: report.data as Referral[], totals: totals.data as Totals[] };
  } });
  const codes = (data?.codes || []).filter((code) => `${code.code} ${code.label} ${code.owner_id}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const matching = new Set(codes.map((code) => code.code));
  const history = (data?.report || []).filter((row) => matching.has(row.code));
  const counts = (data?.totals || []).filter((row) => matching.has(row.code)).reduce((sum, row) => [sum[0] + Number(row.registrations), sum[1] + Number(row.confirmed), sum[2] + Number(row.paid)], [0, 0, 0]);

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setStatus("Copied to clipboard."); }
    catch { setStatus("Could not copy automatically."); }
  }

  function exportHistory() {
    const rows = [["code", "registered_at", "confirmed", "paid"], ...history.map((row) => [row.code, row.registered_at, row.confirmed, row.paid])];
    const body = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "ahbee-affiliate-history.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="mx-auto w-full max-w-5xl space-y-6">
    <header><h1 className="flex items-center gap-2 text-3xl font-bold"><Gift className="text-primary" /> Make money on Ahbee AI</h1><p className="mt-2 text-muted-foreground">Share your affiliate link, invite people to Ahbee AI, and track registrations and paid affiliates.</p></header>
    {status && <p role="status" className="rounded-lg border px-4 py-2 text-sm">{status}</p>}
    {isPending && <p>Loading affiliates…</p>}{isError && <p role="alert">Could not load affiliates. Refresh and try again.</p>}
    {data?.admin && user && <><AdminPlatformOverview userId={user.id} /><ModerationQueue userId={user.id} /><Card><CardHeader><CardTitle>Affiliate Management</CardTitle></CardHeader><CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-muted-foreground">Review applications, manage affiliates and codes, audit commissions, and process manual payouts.</p><Button asChild><Link to="/admin/affiliates">Open Affiliate Management</Link></Button></CardContent></Card></>}
    {data && <div className="grid gap-3 sm:grid-cols-3">{["Total referrals", "Confirmed registrations", "Paying referrals"].map((label, i) => <Card key={label}><CardContent className="pt-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{counts[i]}</p></CardContent></Card>)}</div>}
    {data && <Card><CardHeader><CardTitle>{data.admin ? "Affiliate codes" : "Your affiliate links"}</CardTitle></CardHeader><CardContent className="space-y-4">
      {data.admin && <div className="space-y-2"><Label htmlFor="referral-filter">Search codes and owners</Label><Input id="referral-filter" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>}
      {!codes.length && <p className="text-sm text-muted-foreground">{data.admin ? "No codes match." : "An administrator needs to approve your application and issue an affiliate code."}</p>}
      {codes.map((code) => {
        const url = referralLink(code.code);
        return <div key={code.code} className="space-y-2 rounded-xl border border-border p-3"><p className="font-semibold">{code.code} <span className="text-sm font-normal text-muted-foreground">· {code.active ? "Active" : "Inactive"}</span></p>
          {data.admin && <p className="break-all text-sm text-muted-foreground">Owner: {code.label || code.owner_id}</p>}
          <a href={url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm text-primary underline underline-offset-2">{url.replace(/^https?:\/\//, "")}</a><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void copy(code.code)}><Copy className="mr-1 size-4" /> Copy code</Button><Button size="sm" variant="outline" onClick={() => void copy(url)}>Copy affiliate link</Button></div></div>;
      })}
    </CardContent></Card>}
    {data && <Card><CardHeader><CardTitle>Affiliate history</CardTitle></CardHeader><CardContent className="space-y-3">
      {!history.length ? <p className="text-sm text-muted-foreground">No registrations yet.</p> : <>
        {data.admin && <Button variant="outline" onClick={exportHistory}>Export latest records</Button>}
        <ul className="divide-y divide-border">{history.map((row, index) => <li key={`${row.registered_at}-${index}`} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{new Date(row.registered_at).toLocaleDateString()} · {row.code}</span><span>{row.paid ? "Paid" : row.confirmed ? "Email confirmed" : "Pending confirmation"}</span></li>)}</ul>
      </>}
    </CardContent></Card>}
  </div>;
}
