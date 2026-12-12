"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { callOpenRouter } from "@/lib/api";
import { formatRelativeDate } from "@/lib/utils";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Bot,
  MessageCircle,
  Send,
  Loader2,
  Copy,
  Check,
  X,
  Menu,
  List,
} from "lucide-react";

const suggestedPrompts = [
  "Create a 30-day social media marketing plan for a local bakery",
  "How can I improve my website's SEO for better Google rankings?",
  "Suggest ideas for growing an Instagram account for a fitness brand",
  "Write a marketing strategy for launching a new SaaS product",
  "How do I create effective Facebook ad copy for e-commerce?",
  "What are the best email marketing practices for customer retention?",
];

export default function AIAssistant() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConversation, setActiveConversation] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  [useState<string>("")];
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [newConversation, setNewConversation] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadConversations();
  }, [user]);

  const loadConversations = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("ai_conversations")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    setConversations(data || []);
  };

  const loadMessages = async (conversationId: string) => {
    const { data } = await supabase
      .from("ai_messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    setMessages(data || []);
  };

  const createConversation = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, title: "New Conversation" })
      .select()
      .single();
    if (data) {
      setActiveConversation(data);
      setMessages([]);
      setConversations([data, ...conversations]);
      setNewConversation(false);
    }
  };

  const sendMessage = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !user || loading) return;

    const userMessage = { role: "user", content: input };
    setMessages([...messages, userMessage]);
    setInput("");
    setLoading(true);

    // Save user message
    if (activeConversation) {
      await supabase.from("ai_messages").insert({
        conversation_id: activeConversation.id,
        role: "user",
        content: input,
      });
    } else {
      // Create new conversation
      const { data } = await supabase
        .from("ai_conversations")
        .insert({ user_id: user.id, title: input.slice(0, 50) })
        .select()
        .single();
      if (data) {
        setActiveConversation(data);
        setConversations([data, ...conversations]);
        await supabase.from("ai_messages").insert({
          conversation_id: data.id,
          role: "user",
          content: input,
        });
      }
    }

    try {
      const aiResponse = await callOpenRouter(
        [...messages, userMessage].map((m) => ({
          role: m.role,
          content: m.content,
        })),
        { model: "openrouter/auto", temperature: 0.7, max_tokens: 1500 }
      );

      const assistantMessage = { role: "assistant", content: aiResponse };
      setMessages([...messages, userMessage, assistantMessage]);

      if (activeConversation) {
        await supabase.from("ai_messages").insert({
          conversation_id: activeConversation.id,
          role: "assistant",
          content: aiResponse,
        });
        await supabase
          .from("ai_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", activeConversation.id);
      }
    } catch (err: any) {
      setMessages([...messages, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  }, [input, messages, user, loading, activeConversation, conversations]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Sidebar - Conversations */}
        <div className="w-full lg:w-80 border-r border-border flex flex-col bg-sidebar/50">
          <div className="p-4 border-b border-border">
            <h2 className="text-lg font-bold">AI Assistant</h2>
            <p className="text-sm text-muted-foreground">
              Your AI-powered marketing assistant
            </p>
          </div>

          <div className="flex items-center gap-2 px-4 py-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNewConversation(true)}
              className="w-full"
            >
              <MessageCircle className="w-4 h-4 mr-2" />
              New conversation
            </Button>
          </div>

          <div className="p-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Recent conversations
            </p>
            <div className="space-y-1">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => {
                    setActiveConversation(conv);
                    loadMessages(conv.id);
                  }}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                    activeConversation?.id === conv.id
                      ? "bg-accent text-accent-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent"
                  )}
                >
                  <MessageCircle className="w-4 h-4 shrink-0 opacity-50" />
                  <span className="truncate">{conv.title}</span>
                </button>
              ))}
              {conversations.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-4">
                  No conversations yet
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Main chat area */}
        <div className="flex-1 flex flex-col min-w-0 bg-background">
          {!activeConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <div className="w-16 h-16 rounded-full bg-orange-500/10 flex items-center justify-center mb-4">
                <Bot className="w-8 h-8 text-orange-500" />
              </div>
              <h2 className="text-xl font-bold mb-2">Ask Ahbee AI</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Start a conversation to get AI-powered marketing advice, strategies, and recommendations.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-md">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => {
                      setInput(prompt);
                    }}
                    className="text-left p-3 rounded-lg border border-border bg-card hover:bg-accent text-sm text-foreground hover:text-accent-foreground transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {messages.length === 0 && (
                  <div className="text-center py-12 text-muted-foreground">
                    <MessageCircle className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p>Start the conversation below</p>
                  </div>
                )}
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "flex gap-3 max-w-[80%]",
                      msg.role === "user"
                        ? "ml-auto flex-col-reverse"
                        : "mr-auto"
                    )}
                  >
                    <div
                      className={cn(
                        "p-3 rounded-lg rounded-tr-none shadow-sm",
                        msg.role === "user"
                          ? "bg-orange-500 text-white rounded-tl-none"
                          : "bg-muted text-foreground rounded-tl-none"
                      )}
                    >
                      {msg.content}
                    </div>
                    {msg.role === "assistant" && (
                      <button
                        className="ml-1 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => {
                          navigator.clipboard.writeText(msg.content);
                        }}
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
                {loading && (
                  <div className="flex gap-3 mr-auto">
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                      <Loader2 className="w-4 h-4 animate-spin" />
                    </div>
                    <div className="bg-muted p-3 rounded-lg rounded-tr-none animate-pulse">
                      <div className="h-4 bg-border rounded w-3/4 mb-2" />
                      <div className="h-4 bg-border rounded w-1/2" />
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={sendMessage} className="p-4 border-t border-border bg-background">
                <div className="flex gap-2">
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask about marketing strategy, SEO, content, ads..."
                    disabled={loading}
                    className="flex-1"
                  />
                  <Button type="submit" disabled={loading || !input.trim()}>
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function cn(...classes: (string | boolean | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}