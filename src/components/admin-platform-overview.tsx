import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AdminAdvertisementManager } from "@/components/admin-advertisement-manager";

type Overview = { users: number; published: number; images: number; videos: number; channels: number; pending_memberships: number; paid_subscriptions: number; sites: { name: string; slug: string }[] };

export function AdminPlatformOverview({ userId }: { userId: string }) {
  const { data, isPending, isError } = useQuery({ queryKey: ["admin-platform-overview", userId], queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_platform_overview");
    if (error || !data) throw new Error("Not authorized");
    return data as Overview;
  } });
  return <div className="space-y-4">
    <Card><CardHeader><CardTitle>Platform overview</CardTitle></CardHeader><CardContent className="space-y-4">
      {isPending && <p>Loading overview…</p>}{isError && <p role="alert">Could not load the platform overview.</p>}
      {data && <>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{([['Users', 'users'], ['Published websites', 'published'], ['Images stored', 'images'], ['Videos stored', 'videos'], ['Channels', 'channels'], ['Pending memberships', 'pending_memberships'], ['Active paid subscriptions', 'paid_subscriptions']] as const).map(([label, field]) => <div key={field} className="rounded-lg border p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold">{data[field]}</dd></div>)}</dl>
        <Button variant="outline" asChild><Link to="/chat">Manage community channels</Link></Button>
        {data.sites.length > 0 && <div><h3 className="font-semibold">Recently updated public websites</h3><ul className="mt-2 divide-y">{data.sites.map((site) => <li key={site.slug} className="py-2 text-sm"><a className="break-words text-primary underline" target="_blank" rel="noopener noreferrer" href={`/sites/${site.slug}`}>{site.name}</a></li>)}</ul></div>}
      </>}
    </CardContent></Card>
    <AdminAdvertisementManager userId={userId} />
  </div>;
}
