import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { supabase, type Database } from "@/lib/supabase";
import { useToast } from "@/components/ui/use-toast";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];

type AuthUser = { id: string; email: string };

type AuthContextValue = {
  user: AuthUser | null;
  profile: Profile | null;
  loading: boolean;
  isRecovery: boolean;
  isAuthenticated: boolean;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: any; needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signOut: () => Promise<{ error: any }>;
  resetPassword: (email: string) => Promise<{ error: any }>;
  updatePassword: (newPassword: string) => Promise<{ error: any }>;
  updateProfile: (updates: { full_name?: string | null; avatar_url?: string | null }) => Promise<{ error: any; data?: Profile }>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRecovery, setIsRecovery] = useState(false);
  const { toast } = useToast();
  const profileUserIdRef = useRef<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (profileUserIdRef.current === userId) return;
    profileUserIdRef.current = userId;
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();
    if (data) setProfile(data);
  }, []);

  useEffect(() => {
    let mounted = true;

    // Failsafe: never leave the app stuck on a blank loading screen.
    const failsafe = window.setTimeout(() => {
      if (mounted) setLoading(false);
    }, 4000);

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        setUser({ id: session.user.id, email: session.user.email! });
        loadProfile(session.user.id);
      }
      setLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!mounted) return;
        if (event === "PASSWORD_RECOVERY") {
          setIsRecovery(true);
        }
        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email! });
          await loadProfile(session.user.id);
        } else {
          setUser(null);
          setProfile(null);
          profileUserIdRef.current = null;
        }
        setLoading(false);
      }
    );

    return () => {
      mounted = false;
      window.clearTimeout(failsafe);
      authListener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      const [firstName, ...rest] = fullName.trim().split(/\s+/);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            first_name: firstName || "",
            last_name: rest.join(" "),
            full_name: fullName,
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
          : "Welcome to Ahbee Studio!",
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

  const updateProfile = useCallback(
    async (updates: { full_name?: string | null; avatar_url?: string | null }) => {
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

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isRecovery,
        isAuthenticated: !!user,
        signUp,
        signIn,
        signOut,
        resetPassword,
        updatePassword,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
