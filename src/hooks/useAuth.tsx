import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase, type Database } from "@/lib/supabase";
import { appLink } from "@/lib/links";
import { useToast } from "@/components/ui/use-toast";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];

function sameProfile(a: Profile | null, b: Profile | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a) as (keyof Profile)[];
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
}

function useAuthState() {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);
  const { toast } = useToast();
  const mountedRef = useRef(true);
  const authEventVersionRef = useRef(0);
  const profileRequestRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);
  const loadedProfileUserRef = useRef<string | null>(null);
  const setStableUser = useCallback((next: { id: string; email: string } | null) => {
    setUser((current) => current?.id === next?.id && current?.email === next?.email ? current : next);
  }, []);

  const loadProfile = useCallback((userId: string, force = false) => {
    if (!force && loadedProfileUserRef.current === userId) return Promise.resolve();
    if (profileRequestRef.current?.userId === userId) return profileRequestRef.current.promise;
    const alreadyLoaded = loadedProfileUserRef.current === userId;
    if (!alreadyLoaded) {
      loadedProfileUserRef.current = null;
      setProfile(null);
      setProfileReady(false);
      setProfileLoading(true);
    }
    const promise = (async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,email,first_name,last_name,full_name,username,avatar_url,agency_name,role,created_at,updated_at")
        .eq("id", userId)
        .maybeSingle();
      if (!mountedRef.current || profileRequestRef.current?.promise !== promise) return;
      if (!error) {
        setProfile((current) => sameProfile(current, data) ? current : data);
        loadedProfileUserRef.current = userId;
        setProfileReady(true);
      }
      setProfileLoading(false);
      profileRequestRef.current = null;
    })().catch(() => {
      if (mountedRef.current && profileRequestRef.current?.promise === promise) {
        setProfileLoading(false);
        profileRequestRef.current = null;
      }
    });
    profileRequestRef.current = { userId, promise };
    return promise;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const safetyTimeout = window.setTimeout(() => {
      if (mountedRef.current) setLoading(false);
    }, 5000);

    const authEventVersion = authEventVersionRef.current;
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!mountedRef.current || authEventVersionRef.current !== authEventVersion) return;
        if (session?.user) {
          setStableUser({ id: session.user.id, email: session.user.email! });
          void loadProfile(session.user.id);
        } else {
          setStableUser(null);
          setProfile(null);
          setProfileReady(false);
          setProfileLoading(false);
        }
        setLoading(false);
      })
      .catch(() => {
        if (mountedRef.current) setLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;
      authEventVersionRef.current += 1;
      if (event === "PASSWORD_RECOVERY") setIsRecovery(true);
      if (session?.user) {
        setStableUser({ id: session.user.id, email: session.user.email! });
        void loadProfile(session.user.id);
      } else {
        profileRequestRef.current = null;
        loadedProfileUserRef.current = null;
        setStableUser(null);
        setProfile(null);
        setProfileLoading(false);
        setProfileReady(false);
      }
      setLoading(false);
    });

    return () => {
      mountedRef.current = false;
      window.clearTimeout(safetyTimeout);
      authListener.subscription.unsubscribe();
    };
  }, [loadProfile, setStableUser]);

  const signUp = useCallback(async (email: string, password: string, fullName: string, referralCode: string | undefined, countryName: string | undefined, captchaToken: string) => {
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
          ...(countryName?.trim() ? { country_name: countryName.trim() } : {}),
        },
        emailRedirectTo: appLink("/auth/callback"),
        captchaToken,
      },
    });
    if (error) {
      toast({ title: "Sign up failed", description: error.message, variant: "destructive" });
      return { error, needsConfirmation: false };
    }
    const needsConfirmation = !data.session;
    toast({ title: "Account created", description: needsConfirmation ? "Please check your email to confirm your account." : "Welcome to Ahbee AI!" });
    return { error: null, needsConfirmation };
  }, [toast]);

  const signIn = useCallback(async (email: string, password: string, captchaToken: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
    if (error) {
      toast({ title: "Login failed", description: error.message, variant: "destructive" });
      return { error };
    }
    if (data.user) {
      setStableUser({ id: data.user.id, email: data.user.email || email });
      setIsRecovery(false);
      void loadProfile(data.user.id);
    }
    setLoading(false);
    return { error: null };
  }, [loadProfile, setStableUser, toast]);

  const signInWithGoogle = useCallback(async (captchaToken: string) => {
    try {
      const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (!clientId) {
        toast({ title: "Configuration Error", description: "Google Client ID is missing. Please check your environment variables.", variant: "destructive" });
        console.error("Missing VITE_GOOGLE_CLIENT_ID environment variable.");
        return { error: new Error("Missing Google Client ID") };
      }
      return new Promise<{ error: any | null }>((resolve) => {
        const google = (window as any).google;
        if (!google) {
          toast({ title: "Google Sign-In unavailable", description: "The Google identity library did not load correctly. Please refresh or check your internet connection.", variant: "destructive" });
          return resolve({ error: new Error("GIS not loaded") });
        }
        google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: "popup",
          callback: async (response: any) => {
            try {
              const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: response.credential, options: { captchaToken } });
              if (error) throw error;
              resolve({ error: null });
            } catch (error: any) {
              toast({ title: "Google sign in failed", description: error.message, variant: "destructive" });
              resolve({ error });
            }
          },
        });
        google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed()) {
            console.warn("Google prompt not displayed:", notification.getNotDisplayedReason());
            if (notification.getNotDisplayedReason() === "browser_not_supported") resolve({ error: new Error("Browser not supported for Google Sign-In") });
          }
        });
      });
    } catch (error: any) {
      toast({ title: "Google sign in failed", description: error.message, variant: "destructive" });
      return { error };
    }
  }, [toast]);

  const signInWithOtp = useCallback(async (email: string, userMetadata: Record<string, string> | undefined, captchaToken: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: appLink("/auth/callback"), shouldCreateUser: true, captchaToken, ...(userMetadata ? { data: userMetadata } : {}) },
    });
    if (error) {
      toast({ title: "Email link failed", description: error.message, variant: "destructive" });
      return { error };
    }
    toast({ title: "Check your email", description: "We sent you a sign in link. Open it on this device to finish." });
    return { error: null };
  }, [toast]);

  const signOut = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      try {
        await fetch("/api/wallet/pin/lock", { method: "POST", credentials: "include", headers: { Authorization: `Bearer ${session.access_token}` } });
      } catch {
        // Wallet sessions also expire server-side if the lock request cannot be delivered.
      }
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast({ title: "Logout failed", description: error.message, variant: "destructive" });
      return { error };
    }
    return { error: null };
  }, [toast]);

  const resetPassword = useCallback(async (email: string, captchaToken: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appLink("/auth/update-password"), captchaToken });
    if (error) {
      toast({ title: "Password reset failed", description: error.message, variant: "destructive" });
      return { error };
    }
    toast({ title: "Reset email sent", description: "Check your inbox for instructions to reset your password." });
    return { error: null };
  }, [toast]);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      toast({ title: "Password update failed", description: error.message, variant: "destructive" });
      return { error };
    }
    setIsRecovery(false);
    toast({ title: "Password updated", description: "Your password has been changed successfully." });
    return { error: null };
  }, [toast]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadProfile(user.id, true);
  }, [user, loadProfile]);

  const updateEmail = useCallback(async (newEmail: string) => {
    const { error } = await supabase.auth.updateUser({ email: newEmail }, { emailRedirectTo: appLink("/auth/callback") });
    if (error) {
      toast({ title: "Email update failed", description: error.message, variant: "destructive" });
      return { error };
    }
    toast({ title: "Confirmation email sent", description: "Check your inbox (and the new address) to confirm the email change." });
    return { error: null };
  }, [toast]);

  const updateProfile = useCallback(async (updates: {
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
      .select("id,email,first_name,last_name,full_name,username,avatar_url,agency_name,role,created_at,updated_at")
      .single();
    if (error) {
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
      return { error };
    }
    setProfile(data);
    toast({ title: "Profile updated" });
    return { error: null, data };
  }, [user, toast]);

  return {
    user,
    profile,
    profileLoading,
    profileReady,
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

const AuthContext = createContext<ReturnType<typeof useAuthState> | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useAuthState();
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used within AuthProvider");
  return auth;
}
