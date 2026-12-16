"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, User as UserIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AvatarWithUsername } from "@/components/chat/AvatarWithUsername";

type UserSearchProps = {
  onSelectUser: (userId: string) => void;
};

export function UserSearch({ onSelectUser }: UserSearchProps) {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const handleSearch = async () => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, avatar_url, full_name")
        .ilike("username", `%${query}%`)
        .not("username", "is", null)
        .neq("id", user?.id)
        .limit(20);

      if (error) throw error;
      setResults(data || []);
    } catch (err: any) {
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col min-w-0">
      <div className="p-4 border-b border-border bg-background/50">
        <h1 className="text-xl font-bold">Search Users</h1>
        <p className="text-sm text-muted-foreground">
          Search for other members by username to start a direct message.
        </p>
      </div>

      <div className="p-4">
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by username…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyPress={(e) => e.key === "Enter" && handleSearch()}
            className="pl-9"
          />
        </div>
        <Button onClick={handleSearch} disabled={loading}>
          {loading ? "Searching…" : "Search"}
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {results.length === 0 && query.trim() && !loading ? (
          <div className="text-center py-10">
            <p className="text-muted-foreground">No users found.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {results.map((u) => (
              <Button
                key={u.id}
                onClick={() => onSelectUser(u.id)}
                variant="outline"
                className="w-full justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  <AvatarWithUsername
                    username={u.username}
                    avatarUrl={u.avatar_url}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {u.username}
                    </p>
                    {u.full_name && (
                      <p className="text-xs text-muted-foreground truncate">
                        {u.full_name}
                      </p>
                    )}
                  </div>
                </div>
                <UserIcon className="h-4 w-4 text-muted-foreground" />
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
