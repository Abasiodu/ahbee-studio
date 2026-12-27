import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Gift } from "lucide-react";
import { ModerationQueue } from "@/components/chat/ModerationQueue";
import { AdminPlatformOverview } from "@/components/admin-platform-overview";
import { supabase } from "@/lib/supabase";
import { createShortCode, referralLink } from "@/lib/links";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Code = { code: string; owner_id: string; label: string; active: boolean };
type Owner = { id: string; email: string };
type Referral = { code: string; registered_at: string; confirmed: boolean; paid: boolean };
type Totals = { code: string; registrations: number; confirmed: number; paid: number };

export default function ReferralsPage() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [newCode, setNewCode] = useState("");
  const [keyword, setKeyword] = useState("");
  const [owner, setOwner] = useState<Owner>();
  const [owners, setOwners] = useState<Owner[]>([]);
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const key = ["referrals", user?.id];
  const { data, isPending, isError } = useQuery({ queryKey: key, enabled: !!user, queryFn: async () => {
    const [admin, codes, report, totals] = await Promise.all([
      supabase.rpc("is_chat_admin_verified"), supabase.from("referral_codes").select("code, owner_id, label, active").order("code"),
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

  async function search() {
    setOwner(undefined);
    setStatus("");
    const { data, error } = await supabase.rpc("referral_search_owners", { keyword });
    setOwners(data || []);
    if (error || !data?.length) setStatus(error ? "Could not search users." : "No matching users.");
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!owner || !/^[A-Z0-9]{4,32}$/.test(newCode)) return;
    setBusy(true);
    const { error } = await supabase.from("referral_codes").insert({ code: newCode, owner_id: owner.id, owner_email: owner.email.trim().toLowerCase(), label: owner.email });
    setStatus(error ? (error.code === "23505" ? "That code is already in use." : "Could not issue this affiliate code.") : "Affiliate code issued.");
    if (!error) { setNewCode(""); setOwner(undefined); setOwners([]); await cache.invalidateQueries({ queryKey: key }); }
    setBusy(false);
  }

  function exportHistory() {
    const body = ["code,registered_at,confirmed,paid", ...history.map((row) => [row.code, row.registered_at, row.confirmed, row.paid].join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ahbee-affiliate-history.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="mx-auto max-w-5xl space-y-6">
    <header><h1 className="flex items-center gap-2 text-3xl font-bold"><Gift className="text-primary" /> Make money on Ahbee AI</h1><p className="mt-2 text-muted-foreground">Share your affiliate link, invite people to Ahbee AI, and track registrations and paid affiliates.</p></header>
    {status && <p role="status" className="rounded-lg border px-4 py-2 text-sm">{status}</p>}
    {isPending && <p>Loading affiliates…</p>}{isError && <p role="alert">Could not load affiliates. Refresh and try again.</p>}
    {data?.admin && user && <><AdminPlatformOverview userId={user.id} /><ModerationQueue userId={user.id} /></>}
    {data?.admin && <Card><CardHeader><CardTitle>Affiliate management</CardTitle></CardHeader><CardContent>
      <form className="space-y-3" onSubmit={create}>
        <Label htmlFor="referral-owner-search">Find a user by email</Label>
        <div className="flex gap-2"><Input id="referral-owner-search" value={keyword} onChange={(event) => { setKeyword(event.target.value); setOwner(undefined); setOwners([]); }} /><Button type="button" variant="outline" onClick={search} disabled={keyword.trim().length < 2}>Find user</Button></div>
        {owners.length > 0 && <div className="flex flex-wrap gap-2">{owners.map((item) => <Button type="button" key={item.id} variant={item.id === owner?.id ? "default" : "outline"} onClick={() => setOwner(item)}>{item.email}</Button>)}</div>}
        <Label htmlFor="new-referral-code">New code</Label>
        <div className="flex flex-wrap gap-2"><Input className="flex-1" id="new-referral-code" value={newCode} minLength={4} maxLength={32} pattern="[A-Z0-9]{4,32}" onChange={(event) => setNewCode(event.target.value.toUpperCase())} required />
          <Button type="button" variant="outline" onClick={() => setNewCode(createShortCode(6))}>Generate code</Button><Button disabled={!owner || busy} type="submit">Issue code</Button></div>
      </form>
      <div className="mt-5 space-y-2"><Label htmlFor="referral-filter">Search codes and owners</Label><Input id="referral-filter" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
    </CardContent></Card>}
    {data && <div className="grid gap-3 sm:grid-cols-3">{["Total affiliates", "Successful registrations", "Paying affiliates"].map((label, i) => <Card key={label}><CardContent className="pt-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{counts[i]}</p></CardContent></Card>)}</div>}
    {data && <Card><CardHeader><CardTitle>{data.admin ? "Affiliate codes" : "Your affiliate links"}</CardTitle></CardHeader><CardContent className="space-y-4">
      {!codes.length && <p className="text-sm text-muted-foreground">{data.admin ? "No codes match." : "An administrator needs to issue you an affiliate code."}</p>}
      {codes.map((code) => {
        const url = referralLink(code.code);
        return <div key={code.code} className="space-y-2 rounded-lg border p-3"><p className="font-semibold">{code.code} <span className="text-sm font-normal text-muted-foreground">· {code.active ? "Active" : "Inactive"}</span></p>
          {data.admin && <p className="break-all text-sm text-muted-foreground">Owner: {code.label || code.owner_id}</p>}
          <a href={url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm text-orange-700 underline underline-offset-2 hover:text-orange-800">{url.replace(/^https?:\/\//, "")}</a><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => copy(code.code)}><Copy className="mr-1 size-4" /> Copy code</Button><Button size="sm" variant="outline" onClick={() => copy(url)}>Copy affiliate link</Button>
            {data.admin && <Button size="sm" variant="secondary" onClick={async () => {
              const { error } = await supabase.from("referral_codes").update({ active: !code.active }).eq("code", code.code);
              if (error) setStatus("Could not change the code status."); else await cache.invalidateQueries({ queryKey: key });
            }}>{code.active ? "Deactivate" : "Activate"}</Button>}</div></div>;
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