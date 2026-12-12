"use client";

import { useState, useCallback } from "react";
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
import {
  FileText,
  Copy,
  RefreshCw,
  Save,
  Edit,
  Trash2,
  Layout,
  Smartphone,
  Briefcase,
  MessageCircle,
  CheckCircle,
} from "lucide-react";

const platforms = [
  { value: "instagram", label: "Instagram", icon: Smartphone },
  { value: "facebook", label: "Facebook", icon: MessageCircle },
  { value: "linkedin", label: "LinkedIn", icon: Briefcase },
  { value: "tiktok", label: "TikTok", icon: Smartphone },
  { value: "blog", label: "Blog Article", icon: FileText },
  { value: "website", label: "Website Content", icon: Layout },
  { value: "ad", label: "Advertising Copy", icon: Briefcase },
  { value: "email", label: "Email Marketing", icon: MessageCircle },
];

const tones = [
  { value: "professional", label: "Professional" },
  { value: "casual", label: "Casual" },
  { value: "friendly", label: "Friendly" },
  { value: "persuasive", label: "Persuasive" },
  { value: "humorous", label: "Humorous" },
  { value: "inspirational", label: "Inspirational" },
];

const lengths = [
  { value: "short", label: "Short" },
  { value: "medium", label: "Medium" },
  { value: "long", label: "Long" },
];

export default function ContentGenerator() {
  const { user } = useAuth();
  const [platform, setPlatform] = useState("instagram");
  const [industry, setIndustry] = useState("");
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState("professional");
  const [length, setLength] = useState("medium");
  const [generatedContent, setGeneratedContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  const generateContent = useCallback(async () => {
    if (!topic.trim() || !user) return;
    setLoading(true);

    const platformInfo = platforms.find((p) => p.value === platform);
    const prompt = `Generate ${length} ${platformInfo?.label || platform} content for the ${industry || "general"} industry.
Topic: ${topic}
Tone: ${tone}
Length: ${length}

Please provide engaging, platform-appropriate content with relevant hashtags where applicable.`;

    try {
      const response = await callOpenRouter(
        [
          {
            role: "system",
            content: "You are an expert digital marketing copywriter. Create engaging, platform-optimized content.",
          },
          { role: "user", content: prompt },
        ],
        { model: "openrouter/auto", temperature: 0.8, max_tokens: 1500 }
      );
      setGeneratedContent(response);
      setSaved(false);
    } catch (err: any) {
      alert(`Error generating content: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [platform, industry, topic, tone, length, user]);

  const saveContent = async () => {
    if (!generatedContent || !user) return;
    const { error } = await supabase.from("generated_content").insert({
      user_id: user.id,
      platform,
      industry: industry || null,
      topic,
      tone,
      length,
      content: generatedContent,
      saved: true,
    });
    if (!error) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  };

  const copyContent = () => {
    navigator.clipboard.writeText(generatedContent);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">AI Content Generator</h1>
          <p className="text-muted-foreground">
            Generate high-quality marketing content for any platform using AI
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Configuration panel */}
        <div className="lg:col-span-4 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Content Settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Platform</Label>
                <Select value={platform} onValueChange={setPlatform}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select platform" />
                  </SelectTrigger>
                  <SelectContent>
                    {platforms.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Industry</Label>
                <Input
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g. Fitness, Real Estate, SaaS..."
                />
              </div>

              <div className="space-y-2">
                <Label>Topic</Label>
                <Textarea
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="What do you want to create content about?"
                  className="min-h-[80px]"
                />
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

              <div className="space-y-2">
                <Label>Length</Label>
                <Select value={length} onValueChange={setLength}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select length" />
                  </SelectTrigger>
                  <SelectContent>
                    {lengths.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                onClick={generateContent}
                disabled={loading || !topic.trim()}
                className="w-full py-3"
              >
                {loading ? "Generating..." : "Generate Content"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Content output panel */}
        <div className="lg:col-span-8">
          {generatedContent ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle>Generated Content</CardTitle>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={copyContent}
                    disabled={!generatedContent}
                  >
                    <Copy className="w-3 h-3 mr-1" />
                    Copy
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={generateContent}
                    disabled={loading}
                  >
                    <RefreshCw className="w-3 h-3 mr-1" />
                    Regenerate
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={saveContent}
                    disabled={!generatedContent || saved}
                  >
                    {saved ? (
                      <div className="flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Saved
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Save className="w-3 h-3" />
                        Save
                      </div>
                    )}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="prose prose-sm max-w-none text-foreground">
                  {generatedContent}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="text-center py-20">
                <FileText className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="font-semibold mb-2">No content generated yet</h3>
                <p className="text-muted-foreground">
                  Fill in the settings on the left and click "Generate Content" to create AI-powered marketing content.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}