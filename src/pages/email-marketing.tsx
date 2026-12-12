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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Mail,
  Plus,
  FileText,
  Send,
  Trash2,
  Edit2,
  Clock,
  AlertTriangle,
} from "lucide-react";

const campaignTypes = [
  { value: "promotional", label: "Promotional Email" },
  { value: "newsletter", label: "Newsletter" },
  { value: "welcome", label: "Welcome Email" },
  { value: "abandoned-cart", label: "Abandoned Cart" },
];

const tones = [
  { value: "professional", label: "Professional" },
  { value: "friendly", label: "Friendly" },
  { value: "persuasive", label: "Persuasive" },
  { value: "casual", label: "Casual" },
];

export default function EmailMarketing() {
  const { user } = useAuth();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [draftMode, setDraftMode] = useState(false);

  // Campaign form state
  const [name, setName] = useState("");
  const [subjectLine, setSubjectLine] = useState("");
  const [content, setContent] = useState("");
  const [campaignType, setCampaignType] = useState("promotional");
  const [tone, setTone] = useState("professional");
  const [aiGenerated, setAiGenerated] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadCampaigns();
  }, [user]);

  const loadCampaigns = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("email_campaigns")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    setCampaigns(data || []);
    setLoading(false);
  };

  const generateSubjectLine = async () => {
    if (!name.trim()) return;
    try {
      const response = await callOpenRouter(
        [
          {
            role: "system",
            content: "You are an expert email copywriter. Write compelling subject lines.",
          },
          { role: "user", content: `Write 5 email subject lines for a ${campaignType} campaign called "${name}". Tone: ${tone}. Make them engaging and click-worthy.` },
        ],
        { model: "openrouter/auto", temperature: 0.8, max_tokens: 500 }
      );
      setSubjectLine(response.split("\n")[0] || response);
    } catch (err: any) {
      alert(`Error generating subject line: ${err.message}`);
    }
  };

  const generateContent = async () => {
    if (!name.trim()) return;
    setLoading(true);
    try {
      const response = await callOpenRouter(
        [
          {
            role: "system",
            content: "You are an expert email marketer. Write engaging email content.",
          },
          { role: "user", content: `Write a ${campaignType} email campaign called "${name}". Tone: ${tone}. Include a greeting, body content, call to action, and signature. Make it engaging and professional.` },
        ],
        { model: "openrouter/auto", temperature: 0.7, max_tokens: 1500 }
      );
      setContent(response);
      setAiGenerated(true);
    } catch (err: any) {
      alert(`Error generating content: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const saveCampaign = async () => {
    if (!user || !name.trim()) return;
    setLoading(true);

    const campaignData = {
      user_id: user.id,
      name,
      subject_line: subjectLine || null,
      content: content || null,
      status: draftMode ? "draft" : "ready",
    };

    await supabase.from("email_campaigns").insert(campaignData);
    setLoading(false);
    loadCampaigns();

    // Reset form
    setName("");
    setSubjectLine("");
    setContent("");
    setCampaignType("promotional");
    setTone("professional");
    setAiGenerated(false);
    setDraftMode(false);
  };

  const deleteCampaign = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this campaign?")) return;
    await supabase.from("email_campaigns").delete().eq("id", id);
    loadCampaigns();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Email Marketing</h1>
          <p className="text-muted-foreground">
            Create and manage email campaigns with AI assistance
          </p>
        </div>
        <Button onClick={() => setDraftMode(false)}>
          <Plus className="w-4 h-4 mr-2" />
          New Campaign
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Campaign builder */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Campaign Builder</CardTitle>
              <CardDescription>
                Create email campaigns with AI-generated content
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Campaign Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Summer Sale 2024"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Campaign Type</Label>
                  <Select value={campaignType} onValueChange={setCampaignType}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {campaignTypes.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Tone</Label>
                  <Select value={tone} onValueChange={setTone}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select tone" />
                    </SelectTrigger>
                    <SelectContent>
                      {tones.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Subject Line</Label>
                <div className="flex gap-2">
                  <Input
                    value={subjectLine}
                    onChange={(e) => setSubjectLine(e.target.value)}
                    placeholder="Enter subject line..."
                    className="flex-1"
                  />
                  <Button
                    onClick={generateSubjectLine}
                    disabled={loading || !name.trim()}
                    size="sm"
                  >
                    <Mail className="w-3 h-3 mr-1" />
                    AI
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Email Content</Label>
                <div className="flex gap-2">
                  <Button
                    onClick={generateContent}
                    disabled={loading || !name.trim()}
                    className="flex-1"
                  >
                    {loading ? "Generating..." : "Generate AI Content"}
                  </Button>
                </div>
                <Textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write your email content..."
                  className="min-h-[200px]"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draftMode}
                  onChange={(e) => setDraftMode(e.target.checked)}
                  className="accent-orange-500"
                />
                <Label>Save as draft</Label>
              </div>

              <p className="text-xs text-muted-foreground">
                Emails are not sent automatically. You will need to configure an email provider and approve sending.
              </p>

              <Button
                onClick={saveCampaign}
                disabled={loading || !name.trim()}
                className="w-full py-3"
              >
                {loading ? "Saving..." : "Save Campaign"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Campaign list */}
        <div className="lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle>Campaigns</CardTitle>
              <CardDescription>{campaigns.length} campaign(s)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Campaign</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-center">Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {campaigns.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                          No campaigns yet
                        </TableCell>
                      </TableRow>
                    ) : (
                      campaigns.map((campaign) => (
                        <TableRow key={campaign.id}>
                          <TableCell>
                            <div className="font-medium">{campaign.name}</div>
                            {campaign.subject_line && (
                              <div className="text-xs text-muted-foreground">
                                "{campaign.subject_line}"
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <span className="text-xs capitalize">{campaignTypeLabel(campaign)}</span>
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={
                                campaign.status === "draft"
                                  ? "secondary"
                                  : campaign.status === "ready"
                                  ? "default"
                                  : "outline"
                              }
                            >
                              {campaign.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setName(campaign.name);
                                setSubjectLine(campaign.subject_line || "");
                                setContent(campaign.content || "");
                              }}
                            >
                              <Edit2 className="w-3 h-3 mr-1" />
                              Edit
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => deleteCampaign(campaign.id)}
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
            <CardFooter>
              <p className="text-xs text-muted-foreground">
                Campaigns are saved as drafts or ready. Actual email delivery requires a configured email provider and your explicit approval.
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}

function campaignTypeLabel(campaign: any): string {
  const typeMap: Record<string, string> = {
    promotional: "Promotional",
    newsletter: "Newsletter",
    welcome: "Welcome",
    "abandoned-cart": "Abandoned Cart",
  };
  return typeMap[campaign?.campaign_type || campaign.type || "promotional"] || "Campaign";
}