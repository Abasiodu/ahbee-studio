import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const actions = [
  ["dismiss", "Dismiss"], ["remove", "Remove message"], ["warn", "Warn user"], ["restrict", "Restrict for 24 hours"], ["suspend", "Suspend community posting"],
] as const;

export function ModerationQueue({ userId }: { userId: string }) {
  const cache = useQueryClient();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const key = ["community-moderation", userId, history];
  const { data, isPending, isError } = useQuery({ queryKey: key, queryFn: async () => {
    const request = supabase.from("community_reports").select("id,scope,message_excerpt,has_attachment,reason,created_at,action,reviewed_at,reported_user_id,restriction_lifted_at").order("created_at", { ascending: false }).limit(50);
    const { data, error } = await (history ? request.not("action", "is", null) : request.is("action", null));
    if (error) throw error;
    return data;
  } });

  async function resolve(id: string, decision: string, label: string) {
    if (!window.confirm(`${label} and close this report?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("resolve_community_report", { report: id, decision });
    setStatus(error ? "Could not resolve this report." : "Report resolved and recorded in history.");
    if (!error) await cache.invalidateQueries({ queryKey: ["community-moderation", userId] });
    setBusy(false);
  }

  return <Card><CardHeader><CardTitle>Community moderation</CardTitle></CardHeader><CardContent className="space-y-3">
    <div className="flex gap-2"><Button variant={history ? "outline" : "default"} size="sm" onClick={() => setHistory(false)}>Pending reports</Button><Button variant={history ? "default" : "outline"} size="sm" onClick={() => setHistory(true)}>Moderation history</Button></div>
    {status && <p role="status" className="text-sm">{status}</p>}{isPending && <p>Loading reports…</p>}{isError && <p role="alert">Could not load reports.</p>}
    {data?.length === 0 && <p className="text-sm text-muted-foreground">{history ? "No reviewed reports yet." : "No pending reports."}</p>}
    {data?.map((item) => <article key={item.id} className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-semibold">{item.reason} · {item.scope === "dm" ? "Reported direct message" : "Channel message"} · {new Date(item.created_at).toLocaleString()}</p>
      <p className="break-all text-xs text-muted-foreground">Reported user: {item.reported_user_id || "Account no longer available"}</p>
      <blockquote className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">{item.message_excerpt || "No text in this message."}</blockquote>
      {item.has_attachment && <p className="text-xs text-muted-foreground">This message included an attachment.</p>}
      {item.action ? <div className="space-y-2 text-sm"><p>Resolved: {actions.find(([value]) => value === item.action)?.[1]} · {new Date(item.reviewed_at).toLocaleString()}</p>{item.restriction_lifted_at ? <p>Restriction lifted.</p> : item.action === "suspend" && <Button size="sm" variant="outline" onClick={async () => { const { error } = await supabase.rpc("lift_community_restriction", { report: item.id }); setStatus(error ? "No matching active suspension." : "Suspension lifted."); if (!error) await cache.invalidateQueries({ queryKey: key }); }}>Lift suspension</Button>}</div> : <div className="flex flex-wrap gap-2">{actions.map(([value, label]) => <Button type="button" key={value} size="sm" variant={value === "remove" || value === "suspend" ? "destructive" : "outline"} disabled={busy} onClick={() => void resolve(item.id, value, label)}>{label}</Button>)}</div>}
    </article>)}
  </CardContent></Card>;
}
