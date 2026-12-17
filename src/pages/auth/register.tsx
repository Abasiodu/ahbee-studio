"use client";

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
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
import { Mail, Lock, User, ArrowRight } from "lucide-react";

export default function RegisterPage() {
  const [params] = useSearchParams();
  const [referralCode, setReferralCode] = useState((params.get("ref") || "").trim().toUpperCase().slice(0, 32));
  const [referralError, setReferralError] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const navigate = useNavigate();
  const { signUp, signInWithGoogle } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setReferralError("");
    const code = referralCode.trim().toUpperCase();
    if (code) {
      const { data, error } = await supabase.rpc("referral_code_is_active", { input_code: code });
      if (error || !data) {
        setReferralError(error ? "Could not check the referral code. Try again." : "This referral code is invalid or inactive.");
        setLoading(false);
        return;
      }
    }
    const { error, needsConfirmation } = await signUp(email, password, fullName, code);
    setLoading(false);
    if (!error && !needsConfirmation) {
      navigate("/dashboard");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md shadow-2xl">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 mb-4">
            <div className="w-10 h-10 rounded-lg bg-orange-500 flex items-center justify-center">
              <span className="text-white font-bold">A</span>
            </div>
            <span className="text-2xl font-bold tracking-tight">Ahbee AI</span>
          </div>
          <CardTitle>Create an account</CardTitle>
          <CardDescription>
            Join Ahbee AI to manage your digital marketing activities with AI
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full name</Label>
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-muted-foreground shrink-0" />
                <Input
                  id="fullName"
                  type="text"
                  placeholder="John Doe"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="pl-8"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                <Input
                  id="email"
                  type="email"
                  placeholder="you@company.com"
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
                  autoComplete="new-password"
                  required
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Must be at least 8 characters
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="referral-code">Referral code (optional)</Label>
              <Input id="referral-code" autoComplete="off" maxLength={32} value={referralCode} onChange={(event) => setReferralCode(event.target.value.toUpperCase())} />
              {referralError && <p role="alert" className="text-sm text-destructive">{referralError}</p>}
            </div>
            <Button type="submit" className="w-full py-3" disabled={loading}>
              {loading ? "Creating account..." : "Create account"}
            </Button>
          </form>

          <div className="mt-5 space-y-3">
            {referralCode.trim() && <p className="text-xs text-muted-foreground">Use email registration to apply a referral code.</p>}
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span>or</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full py-3"
              disabled={googleLoading || !!referralCode.trim()}
              onClick={async () => {
                setGoogleLoading(true);
                await signInWithGoogle();
                setGoogleLoading(false);
              }}
            >
              {googleLoading ? "Opening Google..." : "Continue with Google"}
            </Button>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-4">
          <p className="text-xs text-muted-foreground text-center">
            By creating an account, you agree to our{" "}
            <Link to="/terms" className="text-orange-600 hover:text-orange-500 underline underline-offset-2">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link to="/privacy-policy" className="text-orange-600 hover:text-orange-500 underline underline-offset-2">
              Privacy Policy
            </Link>
            .
          </p>
          <p className="text-sm text-muted-foreground text-center">
            Already have an account?{" "}
            <Link to="/auth/login" className="text-orange-600 hover:text-orange-500 font-medium">
              Sign in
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