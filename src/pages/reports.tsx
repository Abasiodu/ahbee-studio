"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { callAIStream } from "@/lib/api";
import { AiText } from "@/components/ai-text";
import { formatDate } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BarChart3,
  Plus,
  Trash2,
  Edit2,
  Info,
  Loader2,
  AlertTriangle,
  Eye,
  X,
  Sparkles,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const emptyForm = {
  title: "",
  campaignPerformance: "",
  websiteTraffic: "",
  leads: "",
  dataSource: "manual",
};

export default function ReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aiExplanation, setAiExplanation] = useState("");

  // Detail view
  const [selectedReport, setSelectedReport] = useState<any | null>(null);

  useEffect(() => {
    if (!user) return;
    loadReports();
  }, [user]);

  const loadReports = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("marketing_reports")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (loadError) {
      setError(`Could not load reports: ${loadError.message}`);
    }
    setReports(data || []);
    setLoading(false);
  };

  const generateAIExplanation = async () => {
    if (!form.title.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      // Stream the explanation so it appears instantly as it is written.
      setAiExplanation("");
      let streamed = "";
      const response = await callAIStream(
        [
          {
            role: "system",
            content:
              "You are a marketing analyst. Explain performance data in clear, actionable terms.",
          },
          {
            role: "user",
            content: `Explain this marketing report data: Title: ${form.title}. Campaign Performance: ${form.campaignPerformance || "Not provided"}. Website Traffic: ${form.websiteTraffic || "Not provided"}. Leads: ${form.leads || "Not provided"}. Data Source: ${form.dataSource}. Provide insights and recommendations.`,
          },
        ],
        {
          temperature: 0.7,
          max_tokens: 1000,
          onChunk: (chunk) => {
            streamed += chunk;
            setAiExplanation(streamed);
          },
        }
      );
      setAiExplanation(response);
    } catch (err: any) {
      setError(
        err?.message
          ? `AI explanation failed: ${err.message}. Check that the server has Gemini connected, then try again.`
          : "AI explanation failed. Please try again."
      );
    } finally {
      setGenerating(false);
    }
  };

  const saveReport = async () => {
    if (!user || !form.title.trim()) return;
    setSaving(true);
    setError(null);

    const reportData = {
      user_id: user.id,
      title: form.title,
      campaign_performance: form.campaignPerformance || null,
      website_traffic: form.websiteTraffic || null,
      leads: form.leads || null,
      ai_explanation: aiExplanation || null,
      data_source: form.dataSource,
    };

    let saveError: any = null;
    if (editingId) {
      const res = await supabase
        .from("marketing_reports")
        .update(reportData)
        .eq("id", editingId);
      saveError = res.error;
    } else {
      const res = await supabase.from("marketing_reports").insert(reportData);
      saveError = res.error;
    }

    setSaving(false);
    if (saveError) {
      setError(`Could not save report: ${saveError.message}`);
      return;
    }

    resetForm();
    loadReports();
  };

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setAiExplanation("");
  };

  const startEdit = (report: any) => {
    setEditingId(report.id);
    setForm({
      title: report.title || "",
      campaignPerformance: report.campaign_performance || "",
      websiteTraffic: report.website_traffic || "",
      leads: report.leads || "",
      dataSource: report.data_source || "manual",
    });
    setAiExplanation(report.ai_explanation || "");
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteReport = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this report?")) return;
    await supabase.from("marketing_reports").delete().eq("id", id);
    if (selectedReport?.id === id) setSelectedReport(null);
    if (editingId === id) resetForm();
    loadReports();
  };

  // Chart: reports created per day over the last 14 days (real data)
  const chartData = (() => {
    const days: { label: string; reports: number }[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        reports: reports.filter((r) => (r.created_at || "").slice(0, 10) === key).length,
      });
    }
    return days;
  })();
  const hasChartActivity = chartData.some((d) => d.reports > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Marketing Reports</h1>
          <p className="text-muted-foreground">
            Track campaign performance and generate AI-powered insights
          </p>
        </div>
        <Button
          onClick={() => {
            resetForm();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Plus className="w-4 h-4 mr-2" />
          New Report
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Report builder */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>{editingId ? "Edit Report" : "Create Report"}</CardTitle>
              <CardDescription>
                Record campaign performance and get AI explanations
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Report Title</Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Q3 2024 Marketing Report"
                />
              </div>

              <div className="space-y-2">
                <Label>Data Source</Label>
                <select
                  value={form.dataSource}
                  onChange={(e) => setForm({ ...form, dataSource: e.target.value })}
                  className="w-full p-2 border rounded-lg bg-input"
                >
                  <option value="manual">Manual Entry</option>
                  <option value="google_analytics">Google Analytics (connected)</option>
                  <option value="facebook_ads">Facebook Ads (connected)</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {form.dataSource === "manual"
                    ? "Figures entered manually by you."
                    : "Only choose this if you have connected that platform in Integrations and copied its figures here."}
                </p>
              </div>

              <div className="space-y-2">
                <Label>Campaign Performance</Label>
                <Textarea
                  value={form.campaignPerformance}
                  onChange={(e) => setForm({ ...form, campaignPerformance: e.target.value })}
                  placeholder="e.g. ROAS: 3.2, CTR: 2.5%, CPA: $15"
                  className="min-h-[80px]"
                />
              </div>

              <div className="space-y-2">
                <Label>Website Traffic</Label>
                <Textarea
                  value={form.websiteTraffic}
                  onChange={(e) => setForm({ ...form, websiteTraffic: e.target.value })}
                  placeholder="e.g. Sessions: 15,000, Bounce Rate: 45%"
                  className="min-h-[80px]"
                />
              </div>

              <div className="space-y-2">
                <Label>Leads</Label>
                <Textarea
                  value={form.leads}
                  onChange={(e) => setForm({ ...form, leads: e.target.value })}
                  placeholder="e.g. New leads: 320, Conversion rate: 4.2%"
                  className="min-h-[80px]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>AI Explanation</Label>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={generateAIExplanation}
                    disabled={generating || !form.title.trim()}
                  >
                    {generating ? (
                      <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3 mr-1" />
                    )}
                    Generate
                  </Button>
                </div>
                {aiExplanation ? (
                  <div className="rounded-lg border border-border bg-muted/50 p-3 text-sm max-h-64 overflow-y-auto">
                    <AiText text={aiExplanation} />
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Click Generate to create an AI explanation of the figures above. It will be
                    saved with the report.
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={saveReport}
                  disabled={saving || !form.title.trim()}
                  className="flex-1"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...
                    </>
                  ) : editingId ? (
                    "Update Report"
                  ) : (
                    "Save Report"
                  )}
                </Button>
                {editingId && (
                  <Button variant="outline" onClick={resetForm} disabled={saving}>
                    <X className="w-4 h-4 mr-1" /> Cancel
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Reports list + chart */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Reports Created</CardTitle>
              <CardDescription>Reports saved in the last 14 days</CardDescription>
            </CardHeader>
            <CardContent>
              {hasChartActivity ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="reports" name="Reports" fill="#F97316" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-56 flex flex-col items-center justify-center text-center text-muted-foreground">
                  <BarChart3 className="w-10 h-10 mb-3 opacity-40" />
                  <p className="font-medium">No reports in the last 14 days</p>
                  <p className="text-sm mt-1">Create a report and it will appear here.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reports</CardTitle>
              <CardDescription>{reports.length} report(s)</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Report</TableHead>
                        <TableHead className="text-center">Data Source</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reports.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                            No reports yet. Create your first report using the form.
                          </TableCell>
                        </TableRow>
                      ) : (
                        reports.map((report) => (
                          <TableRow key={report.id}>
                            <TableCell>
                              <div className="font-medium">{report.title}</div>
                              <div className="text-xs text-muted-foreground">
                                {formatDate(report.created_at)}
                                {report.ai_explanation
                                  ? " · AI explanation available"
                                  : " · No AI explanation"}
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge
                                variant={report.data_source === "manual" ? "secondary" : "default"}
                              >
                                {report.data_source.replace("_", " ")}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSelectedReport(report)}
                                >
                                  <Eye className="w-3 h-3 mr-1" />
                                  View
                                </Button>
                                <Button variant="outline" size="sm" onClick={() => startEdit(report)}>
                                  <Edit2 className="w-3 h-3 mr-1" />
                                  Edit
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => deleteReport(report.id)}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Report detail */}
      {selectedReport && (
        <Card className="border-orange-500/40">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>{selectedReport.title}</CardTitle>
              <CardDescription>
                {formatDate(selectedReport.created_at)} ·{" "}
                {selectedReport.data_source.replace("_", " ")}
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSelectedReport(null)}>
              <X className="w-4 h-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                  Campaign Performance
                </p>
                <p className="text-sm whitespace-pre-wrap">
                  {selectedReport.campaign_performance || "Not provided"}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                  Website Traffic
                </p>
                <p className="text-sm whitespace-pre-wrap">
                  {selectedReport.website_traffic || "Not provided"}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                  Leads
                </p>
                <p className="text-sm whitespace-pre-wrap">
                  {selectedReport.leads || "Not provided"}
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-border bg-muted/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" /> AI Explanation
              </p>
              {selectedReport.ai_explanation ? (
                <div className="text-sm">
                  <AiText text={selectedReport.ai_explanation} />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No AI explanation saved for this report. Click Edit, then Generate, then Update
                  Report to add one.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="bg-muted rounded-lg p-4">
        <h3 className="font-semibold mb-2">Data Source Notes</h3>
        <p className="text-sm text-muted-foreground">
          Reports with "Manual Entry" data source contain figures you entered yourself. Reports
          with connected data sources pull from integrated analytics platforms. AI explanations
          are generated using Gemini and apply to both manual and connected data.
        </p>
      </div>
    </div>
  );
}
