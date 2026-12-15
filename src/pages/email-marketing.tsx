"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { callAIStream } from "@/lib/api";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Mail,
  Plus,
  Trash2,
  Edit2,
  Loader2,
  AlertTriangle,
  Sparkles,
  Check,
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

const emptyForm = {
  name: "",
  subjectLine: "",
  content: "",
  campaignType: "promotional",
  tone: "professional",
};

export default function EmailMarketing() {
  const { user } = useAuth();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingSubject, setGeneratingSubject] = useState(false);
  const [generatingContent, setGeneratingContent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  // Campaign form state
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftMode, setDraftMode] = useState(true);

  useEffect(() => {
    if (!user) return;
    loadCampaigns();
  }, [user]);

  const loadCampaigns = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("email_campaigns")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    if (loadError) {
      setError(`Could not load campaigns: ${loadError.message}`);
    }
    setCampaigns(data || []);
    setLoading(false);
  };

  const aiErrorMessage = (err: any, action: string) =>
    err?.message
      ? `${action} failed: ${err.message}. Check that the server has Gemini connected, then try again.`
      : `${action} failed. Please try again.`;

  const generateSubjectLine = async () => {
    if (!form.name.trim()) return;
    setGeneratingSubject(true);
    setError(null);
    try {
      const response = await callAIStream(
        [
          {
            role: "system",
            content: "You are an expert email copywriter. Write compelling subject lines.",
          },
          {
            role: "user",
            content: `Write 5 email subject lines for a ${form.campaignType} campaign called "${form.name}". Tone: ${form.tone}. Make them engaging and click-worthy.`,
          },
        ],
        { temperature: 0.8, max_tokens: 500, onChunk: () => undefined }
      );
      const firstLine = response
        .split("\n")
        .map((l) => l.replace(/^[\d.\-•*)\s]+/, "").trim())
        .find(Boolean);
      setForm((prev) => ({ ...prev, subjectLine: firstLine || response }));
    } catch (err: any) {
      setError(aiErrorMessage(err, "Subject line generation"));
    } finally {
      setGeneratingSubject(false);
    }
  };

  const generateContent = async () => {
    if (!form.name.trim()) return;
    setGeneratingContent(true);
    setError(null);
    try {
      // Stream the email body into the editor as it is written.
      setForm((prev) => ({ ...prev, content: "" }));
      let streamed = "";
      const response = await callAIStream(
        [
          {
            role: "system",
            content: "You are an expert email marketer. Write engaging email content.",
          },
          {
            role: "user",
            content: `Write a ${form.campaignType} email campaign called "${form.name}". Tone: ${form.tone}. Include a greeting, body content, call to action, and signature. Make it engaging and professional.`,
          },
        ],
        {
          temperature: 0.7,
          max_tokens: 1500,
          onChunk: (chunk) => {
            streamed += chunk;
            const snapshot = streamed;
            setForm((prev) => ({ ...prev, content: snapshot }));
          },
        }
      );
      setForm((prev) => ({ ...prev, content: response }));
    } catch (err: any) {
      setError(aiErrorMessage(err, "Email content generation"));
    } finally {
      setGeneratingContent(false);
    }
  };

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setDraftMode(true);
  };

  const saveCampaign = async () => {
    if (!user || !form.name.trim()) return;
    setSaving(true);
    setError(null);

    const campaignData = {
      user_id: user.id,
      name: form.name,
      subject_line: form.subjectLine || null,
      content: form.content || null,
      status: draftMode ? "draft" : "ready",
    };

    let saveError: any = null;
    if (editingId) {
      const res = await supabase
        .from("email_campaigns")
        .update({ ...campaignData, updated_at: new Date().toISOString() })
        .eq("id", editingId);
      saveError = res.error;
    } else {
      const res = await supabase.from("email_campaigns").insert(campaignData);
      saveError = res.error;
    }

    setSaving(false);
    if (saveError) {
      setError(`Could not save campaign: ${saveError.message}`);
      return;
    }

    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2000);
    resetForm();
    loadCampaigns();
  };

  const startEdit = (campaign: any) => {
    setEditingId(campaign.id);
    setForm({
      name: campaign.name || "",
      subjectLine: campaign.subject_line || "",
      content: campaign.content || "",
      campaignType: "promotional",
      tone: "professional",
    });
    setDraftMode(campaign.status !== "ready");
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteCampaign = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this campaign?")) return;
    await supabase.from("email_campaigns").delete().eq("id", id);
    if (editingId === id) resetForm();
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
        <Button
          onClick={() => {
            resetForm();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Plus className="w-4 h-4 mr-2" />
          New Campaign
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Campaign builder */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>{editingId ? "Edit Campaign" : "Campaign Builder"}</CardTitle>
              <CardDescription>
                Create email campaigns with AI-generated content
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Campaign Name</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Summer Sale 2024"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Campaign Type</Label>
                  <Select
                    value={form.campaignType}
                    onValueChange={(v) => setForm({ ...form, campaignType: v })}
                  >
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
                  <Select
                    value={form.tone}
                    onValueChange={(v) => setForm({ ...form, tone: v })}
                  >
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
                    value={form.subjectLine}
                    onChange={(e) => setForm({ ...form, subjectLine: e.target.value })}
                    placeholder="Enter subject line..."
                    className="flex-1"
                  />
                  <Button
                    onClick={generateSubjectLine}
                    disabled={generatingSubject || !form.name.trim()}
                    size="sm"
                    variant="outline"
                  >
                    {generatingSubject ? (
                      <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3 mr-1" />
                    )}
                    AI
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Email Content</Label>
                <Button
                  onClick={generateContent}
                  disabled={generatingContent || !form.name.trim()}
                  className="w-full"
                  variant="outline"
                >
                  {generatingContent ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Generating...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 mr-2" /> Generate AI Content
                    </>
                  )}
                </Button>
                <Textarea
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  placeholder="Write your email content..."
                  className="min-h-[200px]"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="draft-mode"
                  checked={draftMode}
                  onChange={(e) => setDraftMode(e.target.checked)}
                  className="accent-orange-500"
                />
                <Label htmlFor="draft-mode">Save as draft</Label>
              </div>

              <p className="text-xs text-muted-foreground">
                Emails are not sent automatically. Connect your Sender, Brevo or MailerLite
                account in Integrations and approve sending before anything is delivered.
              </p>
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                <p className="font-medium text-foreground">New to API keys?</p>
                <p className="mt-1">
                  An API key is like a private password for sending email through your own account.
                  Copy it from Sender, Brevo or MailerLite settings, paste it once in Integrations,
                  and Ahbee AI will check it and keep it encrypted. You stay in control because
                  nothing sends until you approve it.
                </p>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={saveCampaign}
                  disabled={saving || !form.name.trim()}
                  className="flex-1 py-3"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...
                    </>
                  ) : savedFlash ? (
                    <>
                      <Check className="w-4 h-4 mr-2 text-green-400" /> Saved
                    </>
                  ) : editingId ? (
                    "Update Campaign"
                  ) : (
                    "Save Campaign"
                  )}
                </Button>
                {editingId && (
                  <Button variant="outline" onClick={resetForm} disabled={saving}>
                    Cancel
                  </Button>
                )}
              </div>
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
              {loading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Campaign</TableHead>
                        <TableHead className="text-center">Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campaigns.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                            No campaigns yet. Create your first one with the builder.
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
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => startEdit(campaign)}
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
            <CardFooter>
              <p className="text-xs text-muted-foreground">
                Campaigns are saved as drafts or ready. Actual email delivery requires a
                connected Sender, Brevo or MailerLite account and your explicit approval.
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
