"use client";

import { useState, useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase, getFreshAccessToken } from "@/lib/supabase";
import { useSubscription } from "@/hooks/useSubscription";
import { formatRelativeDate } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Loader2,
  AlertTriangle,
  Info,
  Trash2,
  History,
  CheckCircle,
  XCircle,
} from "lucide-react";

function parseTechnicalSeo(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export default function SEOAudit() {
  const { user } = useAuth();
  const { loading: planLoading, hasFeature } = useSubscription();
  const canAudit = hasFeature("seo_audits");
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [audit, setAudit] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    if (!user || planLoading) return;
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, planLoading]);

  const loadHistory = async () => {
    if (!user) return;
    setLoadingHistory(true);
    const { data } = await supabase
      .from("seo_audits")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);
    setHistory(data || []);
    setLoadingHistory(false);
  };

  const runAudit = useCallback(async () => {
    if (!url.trim() || !canAudit) return;
    setLoading(true);
    setError(null);
    setAudit(null);

    try {
      const doFetch = async (forceRefresh: boolean) => {
        const token = await getFreshAccessToken(forceRefresh);
        return fetch("/api/seo-audit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ url: url.trim() }),
        });
      };
      let response = await doFetch(false);
      if (response.status === 401) {
        response = await doFetch(true);
      }

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.statusMessage || data?.message || `SEO audit failed (HTTP ${response.status})`
        );
      }
      if (!data) {
        throw new Error("The audit returned an empty response. Please try again.");
      }

      setAudit(data);

      // Save to database
      if (user) {
        const { error: insertError } = await supabase.from("seo_audits").insert({
          user_id: user.id,
          url: data.url,
          title: data.title,
          meta_description: data.meta_description,
          heading_structure: data.heading_structure,
          image_alt_text: data.image_alt_text,
          broken_links: data.broken_links,
          load_time: data.load_time,
          mobile_friendly: data.mobile_friendly,
          technical_seo: data.technical_seo,
          content_recommendations: data.content_recommendations,
          overall_score: data.overall_score,
        });
        if (!insertError) {
          loadHistory();
        }
      }
    } catch (err: any) {
      setError(err?.message || "SEO audit failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [url, user, canAudit]);

  const openHistoryItem = (item: any) => {
    if (!canAudit) return;
    setAudit(item);
    setUrl(item.url || "");
    setError(null);
  };

  const deleteHistoryItem = async (item: any) => {
    if (!canAudit) return;
    if (!window.confirm("Delete this audit from your history?")) return;
    await supabase.from("seo_audits").delete().eq("id", item.id);
    setHistory((prev) => prev.filter((h) => h.id !== item.id));
    if (audit?.id === item.id) setAudit(null);
  };

  const technical = parseTechnicalSeo(audit?.technical_seo);
  const recommendations: string[] = audit?.content_recommendations
    ? audit.content_recommendations.split(". ").map((r: string) => r.trim()).filter(Boolean)
    : [];

  const techChecks: { label: string; ok: boolean | null; detail?: string }[] = audit
    ? [
        {
          label: "Viewport meta tag",
          ok: technical.has_viewport ?? audit.mobile_friendly ?? null,
        },
        { label: "Mobile friendly", ok: audit.mobile_friendly ?? null },
        { label: "Canonical tag", ok: technical.has_canonical ?? null },
        { label: "Robots meta tag", ok: technical.has_robots ?? null },
        { label: "Open Graph tags", ok: technical.has_open_graph ?? null },
        {
          label: "Images with alt text",
          ok:
            technical.images_count === undefined
              ? null
              : technical.images_without_alt === 0,
          detail:
            technical.images_count !== undefined
              ? `${technical.images_count} image(s), ${technical.images_without_alt} missing alt text`
              : undefined,
        },
        {
          label: "Links found",
          ok: null,
          detail:
            technical.links_count !== undefined
              ? `${technical.links_count} link(s) on page`
              : undefined,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">SEO Audit Tool</h1>
          <p className="text-muted-foreground">
            Analyze any website for SEO performance and get actionable recommendations
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Enter Website URL</CardTitle>
              <CardDescription>
                We fetch the page and check its title, meta tags, headings, images and technical
                SEO signals.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAudit();
                }}
                className="space-y-2"
              >
                <Label htmlFor="url">Website URL</Label>
                <div className="flex gap-2">
                  <Input
                    id="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="flex-1"
                  />
                  <Button type="submit" disabled={loading || !url.trim() || !canAudit} className="px-4">
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline ml-2">Audit</span>
                  </Button>
                </div>
              </form>
              <p className="text-xs text-muted-foreground">
                Enter a full URL including http:// or https://. Results are saved to your audit
                history below.
              </p>
            </CardContent>
          </Card>

          {error && (
            <Card className="border-destructive">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
                  <div>
                    <h3 className="font-medium text-destructive">Audit Error</h3>
                    <p className="text-sm text-destructive/80">{error}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Audit history */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="w-4 h-4" /> Audit History
              </CardTitle>
              <CardDescription>
                {canAudit ? `${history.length} saved audit(s)` : "Business Pro feature"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!canAudit ? (
                <div className="text-sm text-muted-foreground text-center py-4 space-y-3">
                  <p>
                    SEO audits and improvement recommendations are Business Pro features. Upgrade to
                    Business Pro ($15/month) to run audits and view saved results.
                  </p>
                  <Button asChild size="sm">
                    <Link to="/pricing">Upgrade to Business Pro</Link>
                  </Button>
                </div>
              ) : loadingHistory ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : history.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No audits yet. Run your first audit above.
                </p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="group flex items-start gap-2 rounded-lg border border-border p-3 hover:bg-accent transition-colors"
                    >
                      <button
                        onClick={() => openHistoryItem(item)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-sm font-medium truncate">{item.url}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {item.overall_score !== null && item.overall_score !== undefined && (
                            <Badge
                              variant={
                                item.overall_score >= 70
                                  ? "default"
                                  : item.overall_score >= 40
                                    ? "secondary"
                                    : "destructive"
                              }
                              className="text-[10px]"
                            >
                              Score {item.overall_score}
                            </Badge>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            {formatRelativeDate(item.created_at)}
                          </span>
                        </div>
                      </button>
                      <button
                        onClick={() => deleteHistoryItem(item)}
                        className="shrink-0 p-1 rounded text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-label="Delete audit"
                        title="Delete audit"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-8">
          {loading ? (
            <Card>
              <CardContent className="text-center py-20">
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-orange-500" />
                <h3 className="font-semibold mb-2">Auditing website...</h3>
                <p className="text-muted-foreground">
                  Fetching the page and checking SEO signals. This can take a few seconds.
                </p>
              </CardContent>
            </Card>
          ) : !canAudit ? (
            <Card>
              <CardContent className="text-center py-20">
                <Search className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="font-semibold mb-2">SEO audits are a Business Pro feature</h3>
                <p className="text-muted-foreground max-w-md mx-auto">
                  Upgrade to Business Pro ($15/month) to run SEO audits, website visibility
                  analysis and get SEO improvement recommendations.
                </p>
                <Button asChild className="mt-4">
                  <Link to="/pricing">Upgrade to Business Pro</Link>
                </Button>
              </CardContent>
            </Card>
          ) : !audit ? (
            <Card>
              <CardContent className="text-center py-20">
                <Search className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="font-semibold mb-2">No audit results yet</h3>
                <p className="text-muted-foreground max-w-md mx-auto">
                  Enter a website URL and click Audit to see detailed results, or pick a previous
                  audit from your history.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatCard
                  title="Overall Score"
                  value={audit.overall_score !== null && audit.overall_score !== undefined ? audit.overall_score : "N/A"}
                  subtitle="out of 100"
                />
                <StatCard
                  title="Load Time"
                  value={audit.load_time ? `${audit.load_time}ms` : "N/A"}
                  subtitle="Server response time"
                />
                <StatCard
                  title="Mobile Friendly"
                  value={audit.mobile_friendly ? "Yes" : "No"}
                  subtitle="Viewport meta tag detected"
                />
                <StatCard
                  title="Images"
                  value={
                    technical.images_count !== undefined
                      ? `${technical.images_count}`
                      : audit.image_alt_text
                        ? "Checked"
                        : "N/A"
                  }
                  subtitle={
                    technical.images_without_alt !== undefined
                      ? `${technical.images_without_alt} missing alt text`
                      : "Alt text analysis"
                  }
                />
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Page Title</CardTitle>
                </CardHeader>
                <CardContent>
                  <p>{audit.title || "No title found"}</p>
                  {audit.title && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Length: {audit.title.length} characters
                      {audit.title.length > 60 &&
                        " - Consider shortening (under 60 chars recommended)"}
                      {audit.title.length <= 60 && audit.title.length >= 30 &&
                        " - Good length"}
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Meta Description</CardTitle>
                </CardHeader>
                <CardContent>
                  <p>{audit.meta_description || "No meta description found"}</p>
                  {audit.meta_description && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Length: {audit.meta_description.length} characters
                      {audit.meta_description.length > 160 &&
                        " - Consider shortening (under 160 chars recommended)"}
                      {audit.meta_description.length <= 160 &&
                        audit.meta_description.length >= 120 &&
                        " - Good length"}
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Heading Structure</CardTitle>
                </CardHeader>
                <CardContent>
                  {audit.heading_structure && audit.heading_structure.length > 0 ? (
                    <ul className="space-y-2 text-sm">
                      {audit.heading_structure.map((h: string, i: number) => (
                        <li key={i} className="flex items-center gap-2">
                          <span className="text-xs font-mono text-orange-500">
                            {h.split(":")[0]}
                          </span>
                          <span>{h.split(":").slice(1).join(":").trim()}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">No heading structure found</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Technical SEO Checks</CardTitle>
                  <CardDescription>Signals detected in the page HTML</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {techChecks.map((check) => (
                      <div key={check.label} className="flex items-center justify-between gap-3">
                        <span className="text-sm flex items-center gap-2">
                          {check.ok === true ? (
                            <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                          ) : check.ok === false ? (
                            <XCircle className="w-4 h-4 text-destructive shrink-0" />
                          ) : (
                            <Info className="w-4 h-4 text-muted-foreground shrink-0" />
                          )}
                          {check.label}
                          {check.detail && (
                            <span className="text-xs text-muted-foreground">({check.detail})</span>
                          )}
                        </span>
                        <Badge
                          variant={
                            check.ok === true
                              ? "default"
                              : check.ok === false
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {check.ok === true ? "Present" : check.ok === false ? "Missing" : "Info"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {recommendations.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Recommendations</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      {recommendations.map((rec: string, i: number) => (
                        <div key={i} className="flex items-start gap-2 text-sm">
                          <Info className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                          <p>{rec}</p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: string | number;
  subtitle: string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-baseline gap-1">
          <span className="text-3xl font-bold">{value}</span>
        </div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </CardContent>
    </Card>
  );
}
