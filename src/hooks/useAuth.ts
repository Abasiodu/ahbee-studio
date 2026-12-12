import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";

export type Profile = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  agency_name: string | null;
  role: string | null;
  created_at: string;
  updated_at: string;
};

export function useAuth() {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const loadProfile = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();
    if (data) setProfile(data as Profile);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser({ id: session.user.id, email: session.user.email! });
        loadProfile(session.user.id);
      }
      setLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email! });
          await loadProfile(session.user.id);
        } else {
          setUser(null);
          setProfile(null);
          setLoading(false);
        }
      }
    );

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      const [firstName, ...rest] = fullName.trim().split(/\s+/);
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: new URL("/auth/login", window.location.origin).href,
          data: {
            full_name: fullName,
            first_name: firstName || fullName,
            last_name: rest.join(" "),
          },
        },
      });
      if (error) {
        toast({ title: "Sign up failed", description: error.message, variant: "destructive" });
        return { error };
      }
      toast({ title: "Account created", description: "Please check your email to confirm your account." });
      return { error: null };
    },
    [toast]
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        toast({ title: "Login failed", description: error.message, variant: "destructive" });
        return { error };
      }
      return { error: null };
    },
    [toast]
  );

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast({ title: "Logout failed", description: error.message, variant: "destructive" });
      return { error };
    }
    return { error: null };
  }, [toast]);

  const resetPassword = useCallback(
    async (email: string) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL("/auth/reset-password", window.location.origin).href,
      });
      if (error) {
        toast({ title: "Password reset failed", description: error.message, variant: "destructive" });
        return { error };
      }
      toast({ title: "Reset email sent", description: "Check your inbox for instructions to reset your password." });
      return { error: null };
    },
    [toast]
  );

  const updateProfile = useCallback(
    async (updates: { full_name?: string | null; avatar_url?: string | null }) => {
      if (!user) return { error: new Error("Not authenticated") };
      const payload: Record<string, string | null> = {
        ...updates,
        updated_at: new Date().toISOString(),
      };
      if (updates.full_name !== undefined) {
        const parts = (updates.full_name || "").trim().split(/\s+/).filter(Boolean);
        payload.first_name = parts[0] || null;
        payload.last_name = parts.slice(1).join(" ") || null;
      }
      const { data, error } = await supabase
        .from("profiles")
        .update(payload)
        .eq("id", user.id)
        .select()
        .single();
      if (error) {
        toast({ title: "Update failed", description: error.message, variant: "destructive" });
        return { error };
      }
      setProfile(data as Profile);
      toast({ title: "Profile updated" });
      return { error: null, data };
    },
    [user, toast]
  );

  return {
    user,
    profile,
    loading,
    signUp,
    signIn,
    signOut,
    resetPassword,
    updateProfile,
    isAuthenticated: !!user,
  };
}
