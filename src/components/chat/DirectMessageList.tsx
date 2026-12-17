"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { searchUsersByUsername } from "@/lib/chat";
import { useAuth } from "@/hooks/useAuth";
import { useCreateDM } from "@/hooks/useDirectMessages";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Users, Search, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";

type DirectMessageListProps = {
  onSelect: (conversationId: string) => void;
};

const searchSchema = z.object({
  username: z.string().min(1, "Username is required"),
});

export function DirectMessageList({ onSelect }: DirectMessageListProps) {
  const { user } = useAuth();
  const { create, creating, error: createError } = useCreateDM();
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const form = useForm<z.infer<typeof searchSchema>>({
    resolver: zodResolver(searchSchema),
    defaultValues: { username: "" },
  });

  useEffect(() => {
    if (!user?.id) return;
    void loadConversations();
    const updates = supabase.channel(`dm-list:${user.id}`).on("postgres_changes", { schema: "public", table: "notifications", event: "*", filter: `user_id=eq.${user.id}` }, () => { void loadConversations(false); }).subscribe();
    return () => { void supabase.removeChannel(updates); };
  }, [user?.id]);

  async function loadConversations(spinner = true) {
    if (spinner) setLoading(true);
    try {
      const unreadRequest = supabase.from("notifications").select("entity_id").eq("entity_type", "conversation").eq("read", false);
      const [conversationsResult, unread] = await Promise.all([supabase
        .from("direct_message_conversations")
        .select(`
          *,
          direct_message_participants (
            user_id,
            profiles:community_person (username, avatar_url)
          ),
          direct_messages (
            content,
            created_at,
            sender_id
          )
        `)
        .order("updated_at", { ascending: false })
        .order("created_at", { referencedTable: "direct_messages", ascending: false })
        .limit(1, { referencedTable: "direct_messages" }), unreadRequest]);
      const { data, error } = conversationsResult;

      if (error) throw error;

      // Filter to conversations where current user is a participant
      const myConversations = (data || []).filter((c: any) =>
        c.direct_message_participants.some((p: any) => p.user_id === user?.id)
      );

      // Enrich with other user info
      const enriched = myConversations.map((c: any) => {
        const other = c.direct_message_participants.find(
          (p: any) => p.user_id !== user?.id
        );
        const lastMsg = c.direct_messages?.[0];
        return {
          id: c.id,
          otherUsername: other?.profiles?.username || "Unknown",
          otherAvatarUrl: other?.profiles?.avatar_url || null,
          lastMessage: lastMsg?.content || null,
          lastMessageAt: lastMsg?.created_at || c.updated_at,
          unreadCount: unread.data?.filter((item) => item.entity_id === c.id).length || 0,
        };
      });

      setConversations(enriched.sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt))));
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const handleSearch = async (values: z.infer<typeof searchSchema>) => {
    setSearching(true);
    try {
      setSearchResults((await searchUsersByUsername(values.username)).filter((person) => person.id !== user?.id).slice(0, 10));
    } catch (err: any) {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleStartDM = async (targetUserId: string) => {
    const convId = await create(targetUserId);
    if (convId) {
      setOpen(false);
      form.reset();
      setSearchResults([]);
      onSelect(convId);
    }
  };

  if (loading) {
    return (
      <div className="p-4 flex flex-col items-center justify-center h-full">
        <div className="h-4 w-12 rounded-full bg-muted animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      <div className="space-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Direct Messages
        </h2>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search users…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button
          onClick={() => setOpen(true)}
          className="w-full text-left"
        >
          <Plus className="h-4 w-4 mr-2" />
          Start Conversation
        </Button>
      </div>

      <div className="space-y-1">
        {conversations.length === 0 ? (
          <div className="text-xs text-muted-foreground text-center py-4">
            No conversations yet. Start one by searching for a user.
          </div>
        ) : (
          conversations.map((conv) => (
            <Button
              key={conv.id}
              onClick={() => onSelect(conv.id)}
              variant="outline"
              className="w-full justify-between text-left"
            >
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-full bg-muted overflow-hidden">
                  {conv.otherAvatarUrl ? (
                    <img src={conv.otherAvatarUrl} alt={conv.otherUsername} className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center bg-orange-500/10 text-orange-600 text-xs font-semibold">
                      {conv.otherUsername?.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{conv.otherUsername}</p>
                  {conv.lastMessage && (
                    <p className="text-xs text-muted-foreground truncate">
                      {conv.lastMessage}
                    </p>
                  )}
                </div>
              </div>
              {conv.unreadCount > 0 && <Badge variant="secondary">{conv.unreadCount}</Badge>}
            </Button>
          ))
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start Conversation</DialogTitle>
            <DialogDescription>
              Search for a user by username to start a direct message.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSearch)} className="space-y-4">
              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl><Input {...field} placeholder="Enter username" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={searching || creating}
                >
                  {searching ? "Searching…" : "Search"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
          {searchResults.length > 0 && (
            <div className="p-4 border-t border-border">
              <h3 className="text-xs font-semibold mb-2">Results</h3>
              <div className="space-y-2">
                {searchResults.map((u) => (
                  <Button
                    key={u.id}
                    onClick={() => handleStartDM(u.id)}
                    variant="outline"
                    className="w-full justify-between text-left"
                  >
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded-full bg-muted overflow-hidden">
                        {u.avatar_url ? (
                          <img src={u.avatar_url} alt={u.username} className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-orange-500/10 text-orange-600 text-xs font-semibold">
                            {u.username?.charAt(0).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <span className="font-medium">{u.username}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">Message</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {createError && (
        <div className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-sm text-destructive">
          {createError}
        </div>
      )}
    </div>
  );
}
