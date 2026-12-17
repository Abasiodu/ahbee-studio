import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, type Database } from "@/lib/supabase";
import { useToast } from "@/components/ui/use-toast";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export function useAuth() {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRecovery, setIsRecovery] = useState(false);
  const { toast } = useToast();
  const mountedRef = useRef(true);

  const loadProfile = useCallback(async (userId: string) => {
    try {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();
      if (data && mountedRef.current) setProfile(data);
    } catch {
      // Profile fetch failure must never block the app from rendering.
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    // Safety net: never leave the app stuck in a loading state.
    const safetyTimeout = window.setTimeout(() => {
      if (mountedRef.current) setLoading(false);
    }, 5000);

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!mountedRef.current) return;
        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email! });
          void loadProfile(session.user.id);
        }
        setLoading(false);
      })
      .catch(() => {
        if (mountedRef.current) setLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mountedRef.current) return;
        if (event === "PASSWORD_RECOVERY") {
          setIsRecovery(true);
        }
        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email! });
          void loadProfile(session.user.id);
        } else {
          setUser(null);
          setProfile(null);
        }
        // Always resolve loading on any auth event — this is what
        // prevents a permanently blank screen for signed-in users.
        setLoading(false);
      }
    );

    return () => {
      mountedRef.current = false;
      window.clearTimeout(safetyTimeout);
      authListener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string, referralCode?: string) => {
      const [firstName, ...rest] = fullName.trim().split(/\s+/);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            first_name: firstName || "",
            last_name: rest.join(" "),
            full_name: fullName,
            ...(referralCode ? { referral_code: referralCode } : {}),
          },
          emailRedirectTo: new URL("/auth/callback", window.location.origin).href,
        },
      });
      if (error) {
        toast({ title: "Sign up failed", description: error.message, variant: "destructive" });
        return { error, needsConfirmation: false };
      }
      const needsConfirmation = !data.session;
      toast({
        title: "Account created",
        description: needsConfirmation
          ? "Please check your email to confirm your account."
          : "Welcome to Ahbee AI!",
      });
      return { error: null, needsConfirmation };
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

  const signInWithGoogle = useCallback(async () => {
    try {
      const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

      // If no client ID is configured, fall back to standard redirect OAuth
      if (!clientId) {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: new URL("/auth/callback", window.location.origin).href,
            queryParams: { access_type: "offline", prompt: "consent" },
          },
        });
        if (error) {
          toast({ title: "Google sign in failed", description: error.message, variant: "destructive" });
          return { error };
        }
        return { error: null };
      }

      // ID Token Flow with Google Identity Services
      return new Promise<{ error: any | null }>((resolve) => {
        const google = (window as any).google;
        if (!google) {
          toast({
            title: "Google Sign-In unavailable",
            description: "The Google identity library did not load correctly.",
            variant: "destructive",
          });
          return resolve({ error: new Error("GIS not loaded") });
        }

        google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: "popup",
          callback: async (response: any) => {
            try {
              const { error } = await supabase.auth.signInWithIdToken({
                provider: "google",
                token: response.credential,
              });
              if (error) throw error;
              resolve({ error: null });
            } catch (error: any) {
              toast({ title: "Google sign in failed", description: error.message, variant: "destructive" });
              resolve({ error });
            }
          },
        });

        google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            // If One Tap can't be shown, we could fall back or just log it
            console.warn("Google prompt not displayed:", notification.getNotDisplayedReason());
          }
        });
      });
    } catch (error: any) {
      toast({ title: "Google sign in failed", description: error.message, variant: "destructive" });
      return { error };
    }
  }, [toast]);

  const signInWithOtp = useCallback(
    async (email: string) => {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: new URL("/auth/callback", window.location.origin).href,
          shouldCreateUser: true,
        },
      });
      if (error) {
        toast({ title: "Email link failed", description: error.message, variant: "destructive" });
        return { error };
      }
      toast({
        title: "Check your email",
        description: "We sent you a sign in link. Open it on this device to finish.",
      });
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
        redirectTo: new URL("/auth/update-password", window.location.origin).href,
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

  const updatePassword = useCallback(
    async (newPassword: string) => {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        toast({ title: "Password update failed", description: error.message, variant: "destructive" });
        return { error };
      }
      setIsRecovery(false);
      toast({ title: "Password updated", description: "Your password has been changed successfully." });
      return { error: null };
    },
    [toast]
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadProfile(user.id);
  }, [user, loadProfile]);

  const updateEmail = useCallback(
    async (newEmail: string) => {
      const { error } = await supabase.auth.updateUser(
        { email: newEmail },
        { emailRedirectTo: new URL("/auth/callback", window.location.origin).href }
      );
      if (error) {
        toast({ title: "Email update failed", description: error.message, variant: "destructive" });
        return { error };
      }
      toast({
        title: "Confirmation email sent",
        description: "Check your inbox (and the new address) to confirm the email change.",
      });
      return { error: null };
    },
    [toast]
  );

  const updateProfile = useCallback(
    async (updates: {
      full_name?: string | null;
      avatar_url?: string | null;
      agency_name?: string | null;
    }) => {
      if (!user) return { error: new Error("Not authenticated") };
      const payload: Record<string, string | null> = { ...updates };
      if (updates.full_name !== undefined) {
        const name = (updates.full_name ?? "").trim();
        const [firstName, ...rest] = name.split(/\s+/);
        payload.first_name = firstName || null;
        payload.last_name = rest.join(" ") || null;
      }
      const { data, error } = await supabase
        .from("profiles")
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", user.id)
        .select()
        .single();
      if (error) {
        toast({ title: "Update failed", description: error.message, variant: "destructive" });
        return { error };
      }
      setProfile(data);
      toast({ title: "Profile updated" });
      return { error: null, data };
    },
    [user, toast]
  );

  return {
    user,
    profile,
    loading,
    isRecovery,
    signUp,
    signIn,
    signInWithGoogle,
    signInWithOtp,
    signOut,
    resetPassword,
    updatePassword,
    updateProfile,
    updateEmail,
    refreshProfile,
    isAuthenticated: !!user,
  };
}
