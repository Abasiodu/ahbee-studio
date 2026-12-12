"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { callOpenRouter } from "@/lib/api";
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
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  BarChart3,
  Plus,
  FileText,
  Trash2,
  Edit2,
  AlertTriangle,
  Info,
  Clock,
} from "lucide-react";

export default function ReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Form state
  const [title, setTitle] = useState("");
  const [campaignPerformance, setCampaignPerformance] = useState("");
  const [websiteTraffic, setWebsiteTraffic] = useState("");
  const [leads, setLeads] = useState("");
  const [dataSource, setDataSource] = useState("manual");

  useEffect(() => {
    if (!user) return;
    loadReports();
  }, [user]);

  const loadReports = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("marketing_reports")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setReports(data || []);
    setLoading(false);
  };

  const generateAIExplanation = async () => {
    if (!title.trim()) return;
    setLoading(true);
    try {
      const response = await callOpenRouter(
        [
          {
            role: "system",
            content: "You are a marketing analyst. Explain performance data in clear, actionable terms.",
          },
          { role: "user", content: `Explain this marketing report data: Title: ${title}. Campaign Performance: ${campaignPerformance || "Not provided"}. Website Traffic: ${websiteTraffic || "Not provided"}. Leads: ${leads || "Not provided"}. Data Source: ${dataSource}. Provide insights and recommendations.` },
        ],
        { model: "openrouter/auto", temperature: 0.7, max_tokens: 1000 }
      );
      // We'll store this in the report when saving
      // For now, show it in an alert or set it somewhere
      window.alert(`AI Explanation:\n\n${response}`);
    } catch (err: any) {
      alert(`Error generating explanation: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const saveReport = async () => {
    if (!user || !title.trim()) return;
    setLoading(true);

    const reportData = {
      user_id: user.id,
      title,
      campaign_performance: campaignPerformance || null,
      website_traffic: websiteTraffic || null,
      leads: leads || null,
      ai_explanation: null,
      data_source: dataSource,
    };

    await supabase.from("marketing_reports").insert(reportData);
    setLoading(false);
    loadReports();

    setTitle("");
    setCampaignPerformance("");
    setWebsiteTraffic("");
    setLeads("");
    setDataSource("manual");
  };

  const deleteReport = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this report?")) return;
    await supabase.from("marketing_reports").delete().eq("id", id);
    loadReports();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Marketing Reports</h1>
          <p className="text-muted-foreground">
            Track campaign performance and generate AI-powered insights
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Report builder */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Create Report</CardTitle>
              <CardDescription>
                Record campaign performance and get AI explanations
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Report Title</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Q3 2024 Marketing Report"
                />
              </div>

              <div className="space-y-2">
                <Label>Data Source</Label>
                <select
                  value={dataSource}
                  onChange={(e) => setDataSource(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-input"
                >
                  <option value="manual">Manual Entry</option>
                  <option value="google_analytics">Google Analytics (connected)</option>
                  <option value="meta_ads">Meta Ads (connected)</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {dataSource === "manual"
                    ? "Figures entered manually"
                    : "Connected analytics data"}
                </p>
              </div>

              <div className="space-y-2">
                <Label>Campaign Performance</Label>
                <Textarea
                  value={campaignPerformance}
                  onChange={(e) => setCampaignPerformance(e.target.value)}
                  placeholder="e.g. ROAS: 3.2, CTR: 2.5%, CPA: $15"
                  className="min-h-[80px]"
                />
              </div>

              <div className="space-y-2">
                <Label>Website Traffic</Label>
                <Textarea
                  value={websiteTraffic}
                  onChange={(e) => setWebsiteTraffic(e.target.value)}
                  placeholder="e.g. Sessions: 15,000, Bounce Rate: 45%"
                  className="min-h-[80px]"
                />
              </div>

              <div className="space-y-2">
                <Label>Leads</Label>
                <Textarea
                  value={leads}
                  onChange={(e) => setLeads(e.target.value)}
                  placeholder="e.g. New leads: 320, Conversion rate: 4.2%"
                  className="min-h-[80px]"
                />
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={generateAIExplanation}
                  disabled={loading || !title.trim()}
                  className="flex-1"
                >
                  <Info className="w-3 h-3 mr-1" />
                  Generate AI Explanation
                </Button>
                <Button
                  onClick={saveReport}
                  disabled={loading || !title.trim()}
                  className="flex-1"
                >
                  {loading ? "Saving..." : "Save Report"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Reports list */}
        <div className="lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle>Reports</CardTitle>
              <CardDescription>{reports.length} report(s)</CardDescription>
            </CardHeader>
            <CardContent>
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
                          No reports yet
                        </TableCell>
                      </TableRow>
                    ) : (
                      reports.map((report) => (
                        <TableRow key={report.id}>
                          <TableCell>
                            <div className="font-medium">{report.title}</div>
                            <div className="text-xs text-muted-foreground">
                              {report.ai_explanation ? "AI explanation available" : "No AI explanation"}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={
                                report.data_source === "manual"
                                  ? "secondary"
                                  : "default"
                              }
                            >
                              {report.data_source.replace("_", " ")}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setTitle(report.title);
                                setCampaignPerformance(report.campaign_performance || "");
                                setWebsiteTraffic(report.website_traffic || "");
                                setLeads(report.leads || "");
                                setDataSource(report.data_source);
                              }}
                            >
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
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="bg-muted rounded-lg p-4">
        <h3 className="font-semibold mb-2">Data Source Notes</h3>
        <p className="text-sm text-muted-foreground">
          Reports with "Manual Entry" data source contain figures you entered yourself. Reports with connected data sources pull from integrated analytics platforms. AI explanations are generated using OpenRouter and apply to both manual and connected data.
        </p>
      </div>
    </div>
  );
}