"use client";

import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { getGscStatus, getGscData, type GscData, type GscRow } from "@/lib/gsc";
import { useAuth } from "@/hooks/useAuth";
import { isAdminEmail } from "@/lib/admin";
import { useSubscription } from "@/hooks/useSubscription";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Search,
  Loader2,
  AlertTriangle,
  MousePointerClick,
  Eye,
  Percent,
  TrendingUp,
  RefreshCw,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const ranges = [
  { label: "7D", days: 7 },
  { label: "28D", days: 28 },
  { label: "90D", days: 90 },
];

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function fmt(n: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(n));
}

function fmtCtr(ctr: number): string {
  return `${(ctr * 100).toFixed(2)}%`;
}

function fmtPos(p: number): string {
  return p ? p.toFixed(1) : "N/A";
}

export function GscPanel() {
  const { user } = useAuth();
  const { plan, loading: planLoading, hasFeature } = useSubscription();
  // TEMPORARY: integrations are locked for non-admins while setup is
  // finished (see src/lib/admin.ts), so the panel shows a coming-soon
  // note instead of probing the locked endpoints.
  const isAdmin = isAdminEmail(user?.email);
  const canUseVisibility = hasFeature("website_visibility");
  const [status, setStatus] = useState<string | null>(null);
  const [propertyName, setPropertyName] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<GscData | null>(null);
  const [rangeDays, setRangeDays] = useState(28);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const loadData = useCallback(
    async (start?: string, end?: string) => {
      if (!canUseVisibility || !isAdmin) return;
      setLoading(true);
      setError(null);
      try {
        const result = await getGscData(start, end);
        setData(result);
      } catch (err: any) {
        setError(err?.message || "Could not load Search Console data.");
      } finally {
        setLoading(false);
      }
    },
    [canUseVisibility, isAdmin]
  );

  useEffect(() => {
    // Website visibility analysis is Business Pro only — don't even
    // probe the GSC endpoints for lower plans.
    if (planLoading) return;
    if (!canUseVisibility || !isAdmin) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const s = await getGscStatus();
        if (cancelled) return;
        setStatus(s?.status ?? null);
        setPropertyName(s?.property_name ?? null);
        if (s?.status === "connected" && s?.property_id) {
          loadData();
        }
      } catch {
        if (!cancelled) setStatus(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadData, planLoading, canUseVisibility, isAdmin]);

  const applyPreset = (days: number) => {
    setRangeDays(days);
    setCustomStart("");
    setCustomEnd("");
    const end = new Date();
    end.setDate(end.getDate() - 2);
    const start = new Date(end);
    start.setDate(end.getDate() - (days - 1));
    loadData(iso(start), iso(end));
  };

  const applyCustom = () => {
    if (!customStart || !customEnd) return;
    setRangeDays(0);
    loadData(customStart, customEnd);
  };

  if (checking || planLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-10">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!isAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="w-5 h-5 text-orange-500" />
            Website Visibility Analysis
          </CardTitle>
          <CardDescription>
            Google Search Console connections are coming soon. We are still setting them up.
            this panel will show your clicks, impressions, CTR and rankings here as soon as
            setup is finished.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!canUseVisibility) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="w-5 h-5 text-orange-500" />
            Website Visibility Analysis
          </CardTitle>
          <CardDescription>
            {plan === "growth"
              ? "Website visibility analysis (Google Search Console) is a Business Pro feature. Upgrade to Business Pro ($15/month) to see clicks, impressions, CTR and rankings here."
              : "Website visibility analysis is available on Business Pro ($15/month). Upgrade to unlock Search Console visibility data on your dashboard."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/pricing">
            <Button>
              <Search className="w-4 h-4 mr-2" />
              Upgrade to Business Pro
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (status !== "connected" || !propertyName) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="w-5 h-5 text-orange-500" />
            Google Search Console
          </CardTitle>
          <CardDescription>
            {status === "error"
              ? "Your Search Console connection needs attention. Reconnect it to see live search data here."
              : status === "pending"
                ? "Google sign-in is in progress. Finish connecting in Integrations to see live search data here."
                : "Connect Google Search Console to see real clicks, impressions, CTR and rankings on your dashboard."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/integrations">
            <Button>
              <Search className="w-4 h-4 mr-2" />
              {status === "error" ? "Reconnect Search Console" : "Connect Search Console"}
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const chartData = (data?.daily || []).map((r) => ({
    date: r.key,
    clicks: r.clicks,
    impressions: r.impressions,
  }));

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Search className="w-5 h-5 text-orange-500" />
              Google Search Console
            </CardTitle>
            <CardDescription>
              {propertyName}
              {data ? ` · ${data.startDate} to ${data.endDate}` : ""}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ranges.map((r) => (
              <Button
                key={r.label}
                size="sm"
                variant={rangeDays === r.days ? "default" : "outline"}
                onClick={() => applyPreset(r.days)}
                disabled={loading}
              >
                {r.label}
              </Button>
            ))}
            <div className="flex items-end gap-1.5">
              <div className="space-y-1">
                <Label className="text-[10px]">From</Label>
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 w-[140px]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px]">To</Label>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 w-[140px]"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={applyCustom}
                disabled={loading || !customStart || !customEnd}
              >
                Apply
              </Button>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => loadData(data?.startDate, data?.endDate)}
              disabled={loading}
              aria-label="Refresh Search Console data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && (
          <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
            <p className="text-destructive">{error}</p>
          </div>
        )}

        {loading && !data ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
          </div>
        ) : data ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatTile
                icon={MousePointerClick}
                label="Total Clicks"
                value={fmt(data.totals.clicks)}
              />
              <StatTile icon={Eye} label="Impressions" value={fmt(data.totals.impressions)} />
              <StatTile icon={Percent} label="Avg. CTR" value={fmtCtr(data.totals.ctr)} />
              <StatTile
                icon={TrendingUp}
                label="Avg. Position"
                value={fmtPos(data.totals.position)}
              />
            </div>

            {chartData.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-2">Daily clicks &amp; impressions</p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                      <YAxis yAxisId="left" />
                      <YAxis yAxisId="right" orientation="right" />
                      <Tooltip />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="clicks"
                        name="Clicks"
                        stroke="#F97316"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="impressions"
                        name="Impressions"
                        stroke="#1E3A8A"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <DataTable title="Top Search Queries" rows={data.topQueries} />
              <DataTable title="Top Pages" rows={data.topPages} />
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-8">
            No Search Console data returned for this range yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
}: {
  icon: any;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="w-4 h-4 text-orange-500" />
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-2xl font-bold mt-1.5">{value}</p>
    </div>
  );
}

function DataTable({ title, rows }: { title: string; rows: GscRow[] }) {
  return (
    <div>
      <p className="text-sm font-medium mb-2">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4">No data for this range.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{title === "Top Pages" ? "Page" : "Query"}</TableHead>
                <TableHead className="text-right">Clicks</TableHead>
                <TableHead className="text-right">Impr.</TableHead>
                <TableHead className="text-right">CTR</TableHead>
                <TableHead className="text-right">Pos.</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={`${r.key}-${i}`}>
                  <TableCell className="max-w-[220px] truncate" title={r.key}>
                    {r.key}
                  </TableCell>
                  <TableCell className="text-right">{fmt(r.clicks)}</TableCell>
                  <TableCell className="text-right">{fmt(r.impressions)}</TableCell>
                  <TableCell className="text-right">{fmtCtr(r.ctr)}</TableCell>
                  <TableCell className="text-right">
                    <Badge variant="secondary" className="font-normal">
                      {fmtPos(r.position)}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
