import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { MessageItem } from "@/components/chat/MessageItem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, ArrowRight, MessageCircle, UserPlus } from "lucide-react";
import { fetchRoomByShareToken, type ChatRoom } from "@/lib/chat";
import { useToast } from "@/components/ui/use-toast";
import { TurnstileWidget, captchaErrorMessage } from "@/components/turnstile-widget";

export function ChatInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { user, signUp, isAuthenticated, profile } = useAuth();
  const { toast } = useToast();
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [roomLoading, setRoomLoading] = useState(Boolean(token));
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<"signup" | "login">("signup");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupFullName, setSignupFullName] = useState("");
  const [signupCountry, setSignupCountry] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [authError, setAuthError] = useState("");

  const { messages, loading, error, sendMessage } = useChat(room?.id || null);

  // Load room by share token
  const roomQuery = useQuery({
    queryKey: ["invite-room", token],
    enabled: !!token,
    queryFn: async () => {
      const fetched = await fetchRoomByShareToken(token!);
      if (!fetched) throw new Error("Invalid or expired invite link.");
      return fetched;
    },
  });

  useEffect(() => {
    if (roomQuery.data) {
      setRoom(roomQuery.data);
      setRoomLoading(false);
    }
  }, [roomQuery.data]);

  useEffect(() => {
    if (roomQuery.isError) {
      setRoomLoading(false);
    }
  }, [roomQuery.isError]);

  useEffect(() => {
    if (!token) {
      setRoom(null);
      setRoomLoading(false);
    }
  }, [token]);

  // Join the channel after sign-up
  const handleJoinAfterAuth = useCallback(async () => {
    if (!room || !user) return;
    try {
      const { error } = await supabase
        .from("chat_room_members")
        .upsert({ room_id: room.id, user_id: user.id }, { onConflict: "room_id,user_id" });
      if (error) throw error;
      toast({ title: "Joined channel", description: `You are now a member of #${room.name}.` });
      navigate(`/chat`, { replace: true });
    } catch (err: any) {
      toast({ title: "Join failed", description: err?.message || "Could not join the channel.", variant: "destructive" });
    }
  }, [room, user, navigate, toast]);

  // Auto-join if user is already authenticated
  useEffect(() => {
    if (user && room) {
      void handleJoinAfterAuth();
    }
  }, [user, room, handleJoinAfterAuth]);

  const handleSignup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!signupEmail || !signupPassword || !signupFullName || !signupCountry.trim()) return;
    if (!captchaToken) { setAuthError("Please complete the security verification."); return; }
    setAuthError("");
    setBusy(true);
    try {
      const { error, needsConfirmation } = await signUp(signupEmail, signupPassword, signupFullName, undefined, signupCountry.trim(), captchaToken);
      if (error) throw error;
      if (needsConfirmation) {
        toast({ title: "Check your email", description: "Please confirm your account to join the channel." });
        setShowAuth(false);
      } else {
        await handleJoinAfterAuth();
      }
    } catch (err: any) {
      const message = err?.message || "Could not create account.";
      setAuthError(captchaErrorMessage(message));
      toast({ title: "Sign up failed", description: captchaErrorMessage(message), variant: "destructive" });
    } finally {
      setCaptchaToken(null);
      setCaptchaReset((value) => value + 1);
      setBusy(false);
    }
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!loginEmail || !loginPassword) return;
    if (!captchaToken) { setAuthError("Please complete the security verification."); return; }
    setAuthError("");
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password: loginPassword, options: { captchaToken } });
      if (error) throw error;
      await handleJoinAfterAuth();
    } catch (err: any) {
      const message = err?.message || "Could not sign in.";
      setAuthError(captchaErrorMessage(message));
      toast({ title: "Login failed", description: captchaErrorMessage(message), variant: "destructive" });
    } finally {
      setCaptchaToken(null);
      setCaptchaReset((value) => value + 1);
      setBusy(false);
    }
  };

  if (roomLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Shield className="h-10 w-10 text-orange-600" />
          <p className="text-sm text-muted-foreground">Loading channel…</p>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <Card className="mx-auto mt-20 max-w-md">
        <CardHeader>
          <CardTitle>Invalid Invite Link</CardTitle>
        </CardHeader>
        <CardContent>
          <p>This invite link is invalid or has expired.</p>
          <Button onClick={() => navigate("/chat")}>Go to Channels</Button>
        </CardContent>
      </Card>
    );
  }

  const canPost = isAuthenticated && profile?.username;

  return (
    <section className="min-h-screen bg-background">
      <header className="border-b p-4 bg-orange-50/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-orange-600 flex items-center justify-center text-white">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold">#{room.name}</h1>
              <p className="text-xs text-muted-foreground">Community channel · Open to invited guests</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("/chat")}>
              <ArrowRight className="h-4 w-4 mr-1" /> Open in App
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto py-6">
        {!isAuthenticated && (
          <Card className="mb-6 border-orange-200 bg-orange-50/30">
            <CardHeader className="flex flex-row items-center gap-2 p-4">
              <UserPlus className="h-5 w-5 text-orange-600" />
              <CardTitle className="text-base">Join the conversation</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <p className="mb-4 text-sm">
                You can read messages in this channel, but you’ll need to sign up to post and join the conversation.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button
                  onClick={() => { setShowAuth(true); setAuthMode("signup"); }}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white text-sm"
                >
                  <UserPlus className="h-4 w-4 mr-2" /> Sign Up
                </Button>
                <Button
                  onClick={() => { setShowAuth(true); setAuthMode("login"); }}
                  variant="outline"
                  className="w-full text-sm"
                >
                  <MessageCircle className="h-4 w-4 mr-2" /> Sign In
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex min-h-[40rem] flex-col">
          <header className="space-y-2 border-b p-3">
            <h2 className="font-semibold">Messages</h2>
            {room.description && <p className="text-xs text-muted-foreground">{room.description}</p>}
          </header>

          <div className="max-h-[60vh] flex-1 space-y-3 overflow-y-auto p-4">
            {loading && !messages.length && <p>Loading messages…</p>}
            {!loading && !messages.length && !error && <p className="text-muted-foreground">No messages yet. Be the first to start the conversation.</p>}
            {messages.map((message) => (
              <div className="space-y-1" key={message.id}>
                <MessageItem
                  reportScope="room"
                  key={message.id}
                  message={message}
                  currentUserId={user?.id || ""}
                />
              </div>
            ))}
          </div>

          {canPost ? (
            <MessageComposer
              scope="room"
              id={room.id}
              onSend={(text, image, file, mime, size) => sendMessage(text, null, image, file, mime, size)}
            />
          ) : (
            <div className="border-t p-3 text-center">
              <p className="text-sm text-muted-foreground">
                Sign up to post messages in this channel.
              </p>
            </div>
          )}
        </div>
      </div>

      {showAuth && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setShowAuth(false)}>
          <Card className="w-full max-w-md m-4" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <h2 className="text-lg font-bold">{authMode === "signup" ? "Create Account" : "Sign In"}</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              {authMode === "signup" ? (
                <form onSubmit={handleSignup} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Full name</label>
                    <Input
                      placeholder="John Doe"
                      value={signupFullName}
                      onChange={(e) => setSignupFullName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Country</label>
                    <Input autoComplete="country-name" placeholder="Nigeria, United States, etc." value={signupCountry} onChange={(event) => setSignupCountry(event.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Email</label>
                    <Input
                      type="email"
                      placeholder="you@example.com"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Password</label>
                    <Input
                      type="password"
                      placeholder="••••••••"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      required
                    />
                  </div>
                  <TurnstileWidget resetSignal={captchaReset} onToken={setCaptchaToken} onExpired={() => setAuthError("Security verification expired. Please try again.")} />
                  {authError && <p role="alert" className="text-sm text-destructive">{authError}</p>}
                  <Button type="submit" disabled={busy || !captchaToken} className="w-full bg-orange-600 hover:bg-orange-700">
                    {busy ? "Creating…" : "Create account"}
                  </Button>
                  <p className="text-xs text-center text-muted-foreground">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => { setAuthMode("login"); setCaptchaToken(null); setAuthError(""); setCaptchaReset((value) => value + 1); }}
                      className="underline text-orange-600"
                    >
                      Sign in
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Email</label>
                    <Input
                      type="email"
                      placeholder="you@example.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Password</label>
                    <Input
                      type="password"
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                    />
                  </div>
                  <TurnstileWidget resetSignal={captchaReset} onToken={setCaptchaToken} onExpired={() => setAuthError("Security verification expired. Please try again.")} />
                  {authError && <p role="alert" className="text-sm text-destructive">{authError}</p>}
                  <Button type="submit" disabled={busy || !captchaToken} className="w-full bg-orange-600 hover:bg-orange-700">
                    {busy ? "Signing in…" : "Sign in"}
                  </Button>
                  <p className="text-xs text-center text-muted-foreground">
                    Don't have an account?{" "}
                    <button
                      type="button"
                      onClick={() => { setAuthMode("signup"); setCaptchaToken(null); setAuthError(""); setCaptchaReset((value) => value + 1); }}
                      className="underline text-orange-600"
                    >
                      Sign up
                    </button>
                  </p>
                </form>
              )}
            </CardContent>
            <CardFooter>
              <Button variant="outline" onClick={() => setShowAuth(false)} className="w-full">
                Cancel
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}
    </section>
  );
}
