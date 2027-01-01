"use client";

import { useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { AhbeeLogo } from "@/components/ahbee-logo";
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
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Mail, Lock } from "lucide-react";
import { TurnstileWidget, captchaErrorMessage } from "@/components/turnstile-widget";

export default function LoginPage() {
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState(() => (location.state as { authError?: string } | null)?.authError || "");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [linkSent, setLinkSent] = useState(false);
  const navigate = useNavigate();
  const { signIn, signInWithOtp } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) {
      setRequestError("Please complete the security verification.");
      return;
    }
    setRequestError("");
    setLoading(true);
    try {
      const { error } = await signIn(email, password, captchaToken);
      if (!error) navigate("/dashboard");
      else setRequestError(captchaErrorMessage(error.message));
    } catch (error) {
      setRequestError(error instanceof Error ? captchaErrorMessage(error.message) : "Could not sign in. Please try again.");
    } finally {
      setCaptchaToken(null);
      setCaptchaReset((value) => value + 1);
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md shadow-2xl">
        <CardHeader className="text-center">
          <AhbeeLogo className="mx-auto mb-2 h-24 sm:h-28" />
          <CardTitle>Welcome back</CardTitle>
          <CardDescription>
            Sign in to your Ahbee AI account to manage your marketing activities
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                <Input
                  id="email"
                  type="email"
                  placeholder="your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-8"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-muted-foreground shrink-0" />
                <PasswordInput
                  id="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-8"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" className="accent-orange-500" />
                Remember me
              </label>
              <Link to="/auth/reset-password" className="text-orange-600 hover:text-orange-500 underline underline-offset-4">
                Forgot password?
              </Link>
            </div>
            <TurnstileWidget
              resetSignal={captchaReset}
              onToken={setCaptchaToken}
              onExpired={() => setRequestError("Security verification expired. Please try again.")}
            />
            <Button
              type="submit"
              className="w-full py-3"
              disabled={loading || !captchaToken}
            >
              {loading ? "Signing in..." : "Sign in"}
            </Button>
            {requestError && <p role="alert" className="text-sm text-destructive">{requestError}</p>}
          </form>

          <div className="mt-5 space-y-3">
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={loading || linkSent || !email.trim() || !captchaToken}
              onClick={async () => {
                if (!captchaToken) { setRequestError("Please complete the security verification."); return; }
                setRequestError("");
                setLoading(true);
                try {
                  const { error } = await signInWithOtp(email.trim(), undefined, captchaToken);
                  if (!error) setLinkSent(true);
                  else setRequestError(captchaErrorMessage(error.message));
                } finally {
                  setCaptchaToken(null);
                  setCaptchaReset((value) => value + 1);
                  setLoading(false);
                }
              }}
            >
              {linkSent ? "Sign in link sent. Check your email." : "Email me a sign in link instead"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Enter your email above to receive a sign-in link.
            </p>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground text-center">
            Don't have an account?{" "}
            <Link to="/register" className="text-orange-600 hover:text-orange-500 font-medium">
              Create an account
            </Link>
          </p>
          <p className="text-xs text-muted-foreground text-center">
            Developed by <a href="https://ahbeeagency.com" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Ahbee Agency</a>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
