"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { callAIStream } from "@/lib/api";
import { AiText } from "@/components/ai-text";
import { formatRelativeDate } from "@/lib/utils";
import { UpgradeBanner } from "@/components/subscription/upgrade-banner";
import { FREE_AI_MONTHLY_LIMIT } from "@/lib/plans";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileText,
  Copy,
  RefreshCw,
  Save,
  Edit,
  Trash2,
  Check,
  CheckCircle,
  Loader2,
  AlertTriangle,
  X,
  Send,
  Scissors,
  Expand,
  MessageSquareText,
} from "lucide-react";

const platforms = [
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "tiktok", label: "TikTok" },
  { value: "blog", label: "Blog Article" },
  { value: "website", label: "Website Content" },
  { value: "ad", label: "Advertising Copy" },
  { value: "email", label: "Email Marketing" },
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

const platformLabel = (value: string) =>
  platforms.find((p) => p.value === value)?.label || value;

const toneLabel = (value: string) =>
  tones.find((t) => t.value === value)?.label || value;

type ChatMessage = { role: string; content: string };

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
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Editing
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");

  // Refinement chat. The thread is persisted in the existing
  // ai_conversations / ai_messages tables (one conversation per content
  // session) so follow-ups always modify the current draft in context.
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [refining, setRefining] = useState(false);
  const [toneAction, setToneAction] = useState("friendly");
  const conversationIdRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Saved library
  const [savedItems, setSavedItems] = useState<any[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadSaved();
  }, [user]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, refining]);

  const loadSaved = async () => {
    if (!user) return;
    setLoadingSaved(true);
    const { data } = await supabase
      .from("generated_content")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    setSavedItems(data || []);
    setLoadingSaved(false);
  };

  const resetThread = useCallback(() => {
    conversationIdRef.current = null;
    setChatMessages([]);
    setChatInput("");
  }, []);

  const ensureConversation = async (title: string): Promise<string | null> => {
    if (!user) return null;
    if (conversationIdRef.current) return conversationIdRef.current;
    const { data, error: insertError } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, title: title.slice(0, 60) || "Content draft" })
      .select()
      .single();
    if (insertError || !data) return null;
    conversationIdRef.current = data.id;
    return data.id;
  };

  const persistMessage = async (conversationId: string | null, message: ChatMessage) => {
    if (!conversationId) return;
    await supabase.from("ai_messages").insert({
      conversation_id: conversationId,
      role: message.role,
      content: message.content,
    });
    await supabase
      .from("ai_conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId);
  };

  const aiError = (err: any, action: string) =>
    err?.message
      ? `${action} failed: ${err.message}. Check that the server has Gemini connected, then try again.`
      : `${action} failed. Please try again.`;

  const generateContent = useCallback(async () => {
    if (!topic.trim() || !user) return;
    setLoading(true);
    setError(null);
    setSaved(false);
    setEditing(false);
    setSelectedSavedId(null);
    resetThread();

    const prompt = `Generate ${length} ${platformLabel(platform)} content for the ${industry || "general"} industry.
Topic: ${topic}
Tone: ${tone}
Length: ${length}

Please provide engaging, platform-appropriate content. Do not add hashtags unless I explicitly ask for them.`;

    try {
      // Stream the draft so it appears instantly as it is written.
      setGeneratedContent("");
      let streamed = "";
      const response = await callAIStream(
        [{ role: "user", content: prompt }],
        {
          temperature: 0.8,
          max_tokens: 1500,
          mode: "content",
          onChunk: (chunk) => {
            streamed += chunk;
            setGeneratedContent(streamed);
          },
        }
      );
      setGeneratedContent(response);
      const thread: ChatMessage[] = [
        { role: "user", content: prompt },
        { role: "assistant", content: response },
      ];
      setChatMessages(thread);
      const conversationId = await ensureConversation(topic);
      if (conversationId) {
        for (const message of thread) {
          await persistMessage(conversationId, message);
        }
      }
    } catch (err: any) {
      setError(aiError(err, "Content generation"));
    } finally {
      setLoading(false);
    }
  }, [platform, industry, topic, tone, length, user, resetThread]);

  // Send a follow-up instruction through the existing thread. The server
  // content-mode prompt makes the model return the full revised draft, so
  // every reply becomes the new current content.
  const refineWith = useCallback(
    async (instruction: string) => {
      if (!instruction.trim() || !user || refining || loading) return;
      const userMessage: ChatMessage = { role: "user", content: instruction.trim() };
      const history = [...chatMessages, userMessage];
      setChatMessages(history);
      setChatInput("");
      setRefining(true);
      setError(null);
      setSaved(false);

      const conversationId = conversationIdRef.current || (await ensureConversation(topic));
      if (conversationId) {
        await persistMessage(conversationId, userMessage);
      }

      try {
        // Stream the revised draft into the preview as it arrives.
        setChatMessages([...history, { role: "assistant", content: "" }]);
        let streamed = "";
        const response = await callAIStream(history, {
          temperature: 0.7,
          max_tokens: 1500,
          mode: "content",
          onChunk: (chunk) => {
            streamed += chunk;
            const snapshot = streamed;
            setGeneratedContent(snapshot);
            setChatMessages((prev) => {
              const next = [...prev];
              next[next.length - 1] = { role: "assistant", content: snapshot };
              return next;
            });
          },
        });
        setGeneratedContent(response);
        setChatMessages([...history, { role: "assistant", content: response }]);
        if (conversationId) {
          await persistMessage(conversationId, { role: "assistant", content: response });
        }
      } catch (err: any) {
        setError(aiError(err, "Refinement"));
        setChatMessages(history);
      } finally {
        setRefining(false);
      }
    },
    [chatMessages, user, refining, loading, topic]
  );

  const regenerateContent = useCallback(async () => {
    if (!generatedContent || refining || loading) return;
    await refineWith(
      "Give me a fresh alternative version of the current draft. Keep the same platform, topic, tone and length, but write it differently."
    );
  }, [generatedContent, refining, loading, refineWith]);

  const shortenContent = useCallback(async () => {
    if (!generatedContent || refining || loading) return;
    await refineWith(
      "Shorten the current draft. Keep the key message, offer and call to action, but make it noticeably more concise."
    );
  }, [generatedContent, refining, loading, refineWith]);

  const expandContent = useCallback(async () => {
    if (!generatedContent || refining || loading) return;
    await refineWith(
      "Expand the current draft with more detail, supporting points and examples. Keep the same message and call to action."
    );
  }, [generatedContent, refining, loading, refineWith]);

  const changeTone = useCallback(async () => {
    if (!generatedContent || refining || loading) return;
    await refineWith(
      `Rewrite the current draft in a ${toneLabel(toneAction).toLowerCase()} tone. Keep the same facts, offer and call to action.`
    );
  }, [generatedContent, refining, loading, refineWith, toneAction]);

  const saveContent = async () => {
    if (!generatedContent || !user) return;
    const textToSave = editing ? editText : generatedContent;

    if (selectedSavedId) {
      const { error: updateError } = await supabase
        .from("generated_content")
        .update({
          platform,
          industry: industry || null,
          topic,
          tone,
          length,
          content: textToSave,
          saved: true,
        })
        .eq("id", selectedSavedId);
      if (updateError) {
        setError(`Could not update saved content: ${updateError.message}`);
        return;
      }
      setGeneratedContent(textToSave);
      setEditing(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      loadSaved();
      return;
    }

    const { error: insertError } = await supabase.from("generated_content").insert({
      user_id: user.id,
      platform,
      industry: industry || null,
      topic,
      tone,
      length,
      content: textToSave,
      saved: true,
    });
    if (insertError) {
      setError(`Could not save content: ${insertError.message}`);
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    loadSaved();
  };

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(editing ? editText : generatedContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable — ignore
    }
  };

  const startEdit = () => {
    setEditText(generatedContent);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setEditText("");
  };

  const openSavedItem = (item: any) => {
    setPlatform(item.platform || "instagram");
    setIndustry(item.industry || "");
    setTopic(item.topic || "");
    setTone(item.tone || "professional");
    setLength(item.length || "medium");
    setGeneratedContent(item.content || "");
    setSelectedSavedId(item.id);
    setEditing(false);
    setSaved(false);
    setError(null);
    // Start a fresh refinement thread seeded with the saved draft. Thread
    // history is not stored on generated_content, so earlier refinement
    // steps are not replayed for saved items.
    resetThread();
    if (item.content) {
      setChatMessages([
        {
          role: "user",
          content: `Saved ${platformLabel(item.platform || "instagram")} draft about "${item.topic || "this topic"}".`,
        },
        { role: "assistant", content: item.content },
      ]);
    }
  };

  const deleteSavedItem = async (item: any) => {
    if (!window.confirm("Delete this saved content? This cannot be undone.")) return;
    await supabase.from("generated_content").delete().eq("id", item.id);
    setSavedItems((prev) => prev.filter((i) => i.id !== item.id));
    if (selectedSavedId === item.id) {
      setSelectedSavedId(null);
      setGeneratedContent("");
      resetThread();
    }
  };

  const newContent = () => {
    setGeneratedContent("");
    setTopic("");
    setSelectedSavedId(null);
    setEditing(false);
    setSaved(false);
    setError(null);
    resetThread();
  };

  const busy = loading || refining;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">AI Content Generator</h1>
          <p className="text-muted-foreground">
            Generate high-quality marketing content for any platform using AI
          </p>
        </div>
        <Button variant="outline" onClick={newContent}>
          <FileText className="w-4 h-4 mr-2" />
          New Content
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <UpgradeBanner />

      <p className="text-xs text-muted-foreground">
        Free plan includes limited AI usage ({FREE_AI_MONTHLY_LIMIT} generations/month). Growth and
        Business Pro include unlimited AI usage.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Configuration panel */}
        <div className="lg:col-span-4 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Content Settings</CardTitle>
              <CardDescription>Choose a platform, topic and tone</CardDescription>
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
                disabled={busy || !topic.trim()}
                className="w-full py-3"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  "Generate Content"
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Saved library */}
          <Card>
            <CardHeader>
              <CardTitle>Saved Content</CardTitle>
              <CardDescription>{savedItems.length} saved item(s)</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingSaved ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : savedItems.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  Nothing saved yet. Generate content and click Save to build your library.
                </p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {savedItems.map((item) => (
                    <div
                      key={item.id}
                      className={`group flex items-start gap-2 rounded-lg border p-3 transition-colors ${
                        selectedSavedId === item.id
                          ? "border-orange-500/60 bg-orange-500/5"
                          : "border-border hover:bg-accent"
                      }`}
                    >
                      <button onClick={() => openSavedItem(item)} className="flex-1 min-w-0 text-left">
                        <p className="text-sm font-medium truncate">{item.topic || "Untitled"}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <Badge variant="secondary" className="text-[10px]">
                            {platformLabel(item.platform)}
                          </Badge>
                          {item.tone && (
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {item.tone}
                            </Badge>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            {formatRelativeDate(item.created_at)}
                          </span>
                        </div>
                      </button>
                      <button
                        onClick={() => deleteSavedItem(item)}
                        className="shrink-0 p-1 rounded text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-label="Delete saved content"
                        title="Delete"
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

        {/* Content output panel */}
        <div className="lg:col-span-8 space-y-6">
          {generatedContent ? (
            <>
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
                  <div>
                    <CardTitle>Generated Content</CardTitle>
                    <CardDescription>
                      {platformLabel(platform)}
                      {industry ? ` · ${industry}` : ""} · {tone} · {length}
                      {selectedSavedId ? " · saved item" : ""}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={copyContent}
                      disabled={!generatedContent}
                    >
                      {copied ? (
                        <>
                          <Check className="w-3 h-3 mr-1 text-green-500" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 mr-1" /> Copy
                        </>
                      )}
                    </Button>
                    {!editing ? (
                      <Button variant="outline" size="sm" onClick={startEdit}>
                        <Edit className="w-3 h-3 mr-1" /> Edit
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={cancelEdit}>
                        <X className="w-3 h-3 mr-1" /> Cancel edit
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={regenerateContent}
                      disabled={busy || !generatedContent}
                    >
                      {refining ? (
                        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3 mr-1" />
                      )}{" "}
                      Regenerate
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={saveContent}
                      disabled={!generatedContent || saved}
                    >
                      {saved ? (
                        <>
                          <CheckCircle className="w-3 h-3 mr-1 text-green-500" /> Saved
                        </>
                      ) : (
                        <>
                          <Save className="w-3 h-3 mr-1" /> {selectedSavedId ? "Update" : "Save"}
                        </>
                      )}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {editing ? (
                    <div className="space-y-3">
                      <Textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="min-h-[320px] whitespace-pre-wrap"
                        aria-label="Edit generated content"
                      />
                      <p className="text-xs text-muted-foreground">
                        Edit the text, then click Save to store your changes. Cancel discards them.
                      </p>
                    </div>
                  ) : (
                    <div className="prose prose-sm max-w-none text-foreground">
                      <AiText text={generatedContent} />
                    </div>
                  )}

                  {/* Quick refinement actions */}
                  {!editing && (
                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={shortenContent}
                        disabled={busy}
                      >
                        <Scissors className="w-3 h-3 mr-1" /> Shorten
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={expandContent}
                        disabled={busy}
                      >
                        <Expand className="w-3 h-3 mr-1" /> Expand
                      </Button>
                      <div className="flex items-center gap-2">
                        <Select value={toneAction} onValueChange={setToneAction}>
                          <SelectTrigger className="w-[150px]" aria-label="New tone">
                            <SelectValue placeholder="New tone" />
                          </SelectTrigger>
                          <SelectContent>
                            {tones.map((t) => (
                              <SelectItem key={t.value} value={t.value}>
                                {t.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={changeTone}
                          disabled={busy}
                        >
                          Change tone
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Refinement chat */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquareText className="h-4 w-4 text-orange-500" />
                    Refine with Ahbee AI
                  </CardTitle>
                  <CardDescription>
                    Ask for changes in your own words. Each reply updates the draft above and keeps
                    the conversation context.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
                    {chatMessages.map((msg, idx) => (
                      <div
                        key={idx}
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed break-words ${
                          msg.role === "user"
                            ? "ml-auto bg-orange-500 text-white rounded-br-md whitespace-pre-wrap"
                            : "mr-auto bg-muted text-foreground rounded-bl-md"
                        }`}
                      >
                        {msg.role === "assistant" ? (
                          <AiText text={msg.content} />
                        ) : (
                          msg.content
                        )}
                      </div>
                    ))}
                    {refining && (
                      <div className="mr-auto flex items-center gap-2 rounded-2xl rounded-bl-md bg-muted px-4 py-3 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Updating your draft…
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void refineWith(chatInput);
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="e.g. Make the hook punchier and add a price"
                      disabled={busy}
                      aria-label="Refinement instruction"
                      className="flex-1"
                    />
                    <Button type="submit" disabled={busy || !chatInput.trim()}>
                      {refining ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span className="ml-2 hidden sm:inline">Refine</span>
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardContent className="text-center py-20">
                <FileText className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="font-semibold mb-2">No content generated yet</h3>
                <p className="text-muted-foreground max-w-md mx-auto">
                  Fill in the settings on the left and click "Generate Content" to create
                  AI-powered marketing content. You can then refine it by chatting with Ahbee AI,
                  edit it manually, and save the result to your library.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
