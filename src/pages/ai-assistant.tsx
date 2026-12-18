"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { callAIStream, toUserFacingAiMessage } from "@/lib/api";
import { AiText } from "@/components/ai-text";
import { listActiveAds } from "@/lib/advertisements";
import { AdCard, type AdItem } from "@/components/ad-card";
import { useSubscription } from "@/hooks/useSubscription";
import { cn, formatRelativeDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Bot,
  MessageCircle,
  Send,
  Loader2,
  Copy,
  Check,
  Trash2,
  PanelLeftOpen,
} from "lucide-react";

const suggestedPrompts = [
  "Create a 30-day social media marketing plan for a local bakery",
  "How can I improve my website's SEO for better Google rankings?",
  "Suggest ideas for growing an Instagram account for a fitness brand",
  "Write a marketing strategy for launching a new SaaS product",
  "How do I create effective Facebook ad copy for e-commerce?",
  "What are the best email marketing practices for customer retention?",
];

type ChatMessage = { role: string; content: string };

export default function AIAssistant() {
  const { user } = useAuth();
  const { loading: planLoading } = useSubscription();
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConversation, setActiveConversation] = useState<any | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [showListMobile, setShowListMobile] = useState(false);
  const [sponsoredAds, setSponsoredAds] = useState<AdItem[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConversationRef = useRef<any | null>(null);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    let cancelled = false;
    listActiveAds(6)
      .then((ads) => {
        if (!cancelled) setSponsoredAds(ads);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user || planLoading) return;
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, planLoading]);

  const loadConversations = async () => {
    if (!user) return;
    setLoadingConversations(true);
    const { data, error: loadError } = await supabase
      .from("ai_conversations")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    if (loadError) {
      // Conversations simply stay empty — no error shown to the user.
      console.error("[ai-assistant] could not load conversations:", loadError.message);
    }
    setConversations(data || []);
    setLoadingConversations(false);
  };

  const loadMessages = async (conversationId: string) => {
    const { data } = await supabase
      .from("ai_messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    setMessages((data || []).map((m: any) => ({ role: m.role, content: m.content })));
  };

  const startNewConversation = () => {
    setActiveConversation(null);
    setMessages([]);
    setInput("");
    setShowListMobile(false);
  };

  const selectConversation = (conv: any) => {
    setActiveConversation(conv);
    setShowListMobile(false);
    loadMessages(conv.id);
  };

  const deleteConversation = async (conv: any) => {
    if (!window.confirm("Delete this conversation? This cannot be undone.")) return;
    await supabase.from("ai_messages").delete().eq("conversation_id", conv.id);
    await supabase.from("ai_conversations").delete().eq("id", conv.id);
    setConversations((prev) => prev.filter((c) => c.id !== conv.id));
    if (activeConversationRef.current?.id === conv.id) {
      startNewConversation();
    }
  };

  const ensureConversation = async (firstMessage: string): Promise<string | null> => {
    if (!user) return null;
    const existing = activeConversationRef.current;
    if (existing) return existing.id;

    const { data, error: insertError } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, title: firstMessage.slice(0, 60) })
      .select()
      .single();
    if (insertError || !data) return null;
    setActiveConversation(data);
    activeConversationRef.current = data;
    setConversations((prev) => [data, ...prev]);
    return data.id;
  };

  const sendMessage = useCallback(
    async (e?: React.FormEvent, presetText?: string) => {
      e?.preventDefault();
      const text = (presetText ?? input).trim();
      if (!text || !user || loading) return;

      const userMessage: ChatMessage = { role: "user", content: text };
      const history = [...messages, userMessage];
      setMessages(history);
      setInput("");
      setLoading(true);

      const conversationId = await ensureConversation(text);
      if (conversationId) {
        await supabase.from("ai_messages").insert({
          conversation_id: conversationId,
          role: "user",
          content: text,
        });
      }

      try {
        const apiMessages = history.map((m) => ({ role: m.role, content: m.content }));


        // Stream the reply so it appears instantly, word by word.
        setMessages([...history, { role: "assistant", content: "" }]);
        let streamed = "";
        const aiResponse = await callAIStream(apiMessages, {
          temperature: 0.7,
          max_tokens: 1500,
          mode: "assistant",
          onChunk: (chunk) => {
            streamed += chunk;
            const snapshot = streamed;
            setMessages((prev) => {
              const next = [...prev];
              next[next.length - 1] = { role: "assistant", content: snapshot };
              return next;
            });
          },
        });

        setMessages([...history, { role: "assistant", content: aiResponse }]);

        if (conversationId) {
          await supabase.from("ai_messages").insert({
            conversation_id: conversationId,
            role: "assistant",
            content: aiResponse,
          });
          await supabase
            .from("ai_conversations")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", conversationId);
          loadConversations();
        }
      } catch (err: any) {
        // No error banner — answer in the chat itself with the friendly
        // message (free-limit/upgrade for free users, busy message for
        // paid users). The user's question stays in the thread.
        const friendly = toUserFacingAiMessage(
          err,
          "I'm having trouble answering right now. Please try again in a moment."
        );
        setMessages([...history, { role: "assistant", content: friendly }]);
      } finally {
        setLoading(false);
      }
    },
    [input, messages, user, loading]
  );


  const copyMessage = async (content: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 1500);
    } catch {
      // Clipboard unavailable — ignore
    }
  };

  const chatForm = (
    <form onSubmit={(e) => sendMessage(e)} className="p-4 border-t border-border bg-background">
      <div className="flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything..."
          disabled={loading}
          className="flex-1"
          aria-label="Message Ahbee AI"
        />
        <Button type="submit" disabled={loading || !input.trim()}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline ml-2">Send</span>
        </Button>
      </div>
    </form>
  );

  return (
    <div className="flex h-full flex-col -m-4 sm:-m-6">
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
        {/* Sidebar - Conversations */}
        <div
          className={cn(
            "w-full lg:w-80 shrink-0 border-r border-border flex-col bg-sidebar/50",
            showListMobile ? "flex" : "hidden lg:flex"
          )}
        >
          <div className="p-4 border-b border-border">
            <h2 className="text-lg font-bold">AI Assistant</h2>
            <p className="text-sm text-muted-foreground">
              Your AI-powered marketing assistant
            </p>
          </div>

          <div className="flex items-center gap-2 px-4 py-2">
            <Button variant="outline" size="sm" onClick={startNewConversation} className="w-full">
              <MessageCircle className="w-4 h-4 mr-2" />
              New conversation
            </Button>
          </div>

          <div className="p-2 overflow-y-auto">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-2">
              Recent conversations
            </p>
            {loadingConversations || planLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="space-y-1">
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={cn(
                      "group w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors",
                      activeConversation?.id === conv.id
                        ? "bg-accent text-accent-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent"
                    )}
                  >
                    <button
                      onClick={() => selectConversation(conv)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0 opacity-50" />
                      <span className="min-w-0">
                        <span className="block truncate">{conv.title}</span>
                        {conv.updated_at && (
                          <span className="block text-[11px] text-muted-foreground">
                            {formatRelativeDate(conv.updated_at)}
                          </span>
                        )}
                      </span>
                    </button>
                    <button
                      onClick={() => deleteConversation(conv)}
                      className="shrink-0 p-1 rounded text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label="Delete conversation"
                      title="Delete conversation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {conversations.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No conversations yet. Start one below.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Main chat area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-background">
          <div className="lg:hidden flex items-center gap-2 px-4 py-2 border-b border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowListMobile((v) => !v)}
            >
              <PanelLeftOpen className="w-4 h-4 mr-2" />
              Conversations
            </Button>
            <Button variant="outline" size="sm" onClick={startNewConversation}>
              <MessageCircle className="w-4 h-4 mr-2" />
              New
            </Button>
          </div>


          {!activeConversation && messages.length === 0 ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center text-center p-8">
                <div className="w-16 h-16 rounded-full bg-orange-500/10 flex items-center justify-center mb-4">
                  <Bot className="w-8 h-8 text-orange-500" />
                </div>
                <h2 className="text-xl font-bold mb-2">Ask Ahbee AI</h2>
                <p className="text-muted-foreground mb-6 max-w-md">
                  Ask anything at all: marketing, business, or everyday questions. Your chats
                  are saved to your account automatically.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl">
                  {suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => sendMessage(undefined, prompt)}
                      disabled={loading}
                      className="text-left p-3 rounded-lg border border-border bg-card hover:bg-accent text-sm text-foreground hover:text-accent-foreground transition-colors disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
              {chatForm}
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {messages.length === 0 && !loading && (
                  <div className="text-center py-12 text-muted-foreground">
                    <MessageCircle className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p>Start the conversation below</p>
                  </div>
                )}
                {messages.map((msg, idx) => (
                  <div key={idx} className="contents">
                    {msg.role === "assistant" && sponsoredAds.length > 0 && idx > 0 && idx % 2 === 1 && (
                      <div className="max-w-[85%] sm:max-w-[75%]">
                        <AdCard ad={sponsoredAds[(idx % sponsoredAds.length)]} />
                      </div>
                    )}
                  <div
                    key={`msg-${idx}`}
                    className={cn(
                      "group flex gap-3 max-w-[85%] sm:max-w-[75%]",
                      msg.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto"
                    )}
                  >
                    <div
                      className={cn(
                        "p-3 rounded-lg shadow-sm break-words",
                        msg.role === "user"
                          ? "bg-orange-500 text-white rounded-tr-none whitespace-pre-wrap"
                          : "bg-muted text-foreground rounded-tl-none"
                      )}
                    >
                      {msg.role === "assistant" ? (
                        <AiText text={msg.content} />
                      ) : (
                        msg.content
                      )}
                    </div>
                    {msg.role === "assistant" && (
                      <button
                        className="self-start mt-1 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-foreground"
                        onClick={() => copyMessage(msg.content, idx)}
                        aria-label="Copy response"
                        title="Copy response"
                      >
                        {copiedIndex === idx ? (
                          <Check className="w-3.5 h-3.5 text-green-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex gap-3 mr-auto">
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                      <Loader2 className="w-4 h-4 animate-spin" />
                    </div>
                    <div className="bg-muted p-3 rounded-lg rounded-tl-none animate-pulse">
                      <div className="h-4 bg-border rounded w-48 mb-2" />
                      <div className="h-4 bg-border rounded w-32" />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
              {chatForm}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
