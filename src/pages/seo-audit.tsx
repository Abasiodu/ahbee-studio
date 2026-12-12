"use client";

import { useState, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
  CheckCircle,
  AlertTriangle,
  Info,
  Copy,
  RefreshCw,
} from "lucide-react";

export default function SEOAudit() {
  const { user } = useAuth();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [audit, setAudit] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAudit = useCallback(async () => {
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    setAudit(null);

    try {
      const response = await fetch("/api/seo-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "SEO audit failed");
      }

      const data = await response.json();
      setAudit(data);

      // Save to database
      if (user) {
        await supabase.from("seo_audits").insert({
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
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [url, user]);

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
        <div className="lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Enter Website URL</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="url">Website URL</Label>
                <div className="flex gap-2">
                  <Input
                    id="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="flex-1"
                  />
                  <Button
                    onClick={runAudit}
                    disabled={loading || !url.trim()}
                    className="px-4"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Enter a full URL including http:// or https://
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
        </div>

        <div className="lg:col-span-8">
          {!audit ? (
            <Card>
              <CardContent className="text-center py-20">
                <Search className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="font-semibold mb-2">No audit results yet</h3>
                <p className="text-muted-foreground">
                  Enter a website URL above to run an SEO audit and see detailed results.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <StatCard
                  title="Overall Score"
                  value={audit.overall_score !== null ? audit.overall_score : "N/A"}
                  subtitle="out of 100"
                />
                <StatCard
                  title="Load Time"
                  value={audit.load_time ? `${audit.load_time}ms` : "N/A"}
                  subtitle="Page loading performance"
                />
                <StatCard
                  title="Mobile Friendly"
                  value={audit.mobile_friendly ? "Yes" : "No"}
                  subtitle="Viewport meta tag detected"
                />
                <StatCard
                  title="Images"
                  value={audit.image_alt_text ? "Checked" : "N/A"}
                  subtitle="Alt text analysis"
                />
              </div>

              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Page Title</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p>{audit.title || "No title found"}</p>
                    {audit.title && (
                      <p className="text-xs text-muted-foreground mt-2">
                        Length: {audit.title.length} characters
                        {audit.title.length > 60 && " - Consider shortening (under 60 chars recommended)"}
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
                        {audit.meta_description.length > 160 && " - Consider shortening (under 160 chars recommended)"}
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
                            <span className="text-xs font-mono text-orange-500">{h.split(":")[0]}</span>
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
                    <CardTitle>Technical SEO</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Viewport meta tag</span>
                        <Badge variant={audit.mobile_friendly ? "default" : "secondary"}>
                          {audit.mobile_friendly ? "Present" : "Missing"}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Mobile friendly</span>
                        <Badge variant={audit.mobile_friendly ? "default" : "destructive"}>
                          {audit.mobile_friendly ? "Yes" : "No"}
                        </Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {audit.content_recommendations && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Recommendations</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        {audit.content_recommendations.split(". ").map((rec: string, i: number) => (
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ title, value, subtitle }: { title: string; value: string | number; subtitle: string }) {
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