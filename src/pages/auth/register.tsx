"use client";

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { PasswordInput } from "@/components/password-input";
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
import { Label } from "@/components/ui/label";
import { Mail, User } from "lucide-react";
import { TurnstileWidget, captchaErrorMessage } from "@/components/turnstile-widget";

export default function RegisterPage() {
  const [params] = useSearchParams();
  const [referralCode, setReferralCode] = useState((params.get("ref") || "").trim().toUpperCase().slice(0, 32));
  const [referralError, setReferralError] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [countryName, setCountryName] = useState("");
  const [loading, setLoading] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [authError, setAuthError] = useState("");
  const navigate = useNavigate();
  const { signUp } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) { setAuthError("Please complete the security verification."); return; }
    if (password.length < 8) { setAuthError("Password must be at least 8 characters."); return; }
    if (password !== confirmPassword) { setAuthError("Passwords do not match."); return; }
    setLoading(true);
    setReferralError("");
    setAuthError("");
    const code = referralCode.trim().toUpperCase();
    if (code) {
      const { data, error } = await supabase.rpc("referral_code_is_active", { input_code: code });
      if (error || !data) {
        setReferralError(error ? "Could not check the affiliate code. Try again." : "This affiliate code is invalid or inactive.");
        setLoading(false);
        return;
      }
    }
    try {
      const { error, needsConfirmation: confirmationRequired } = await signUp(
        email,
        password,
        fullName,
        code || undefined,
        countryName.trim(),
        captchaToken,
      );
      if (error) setAuthError(captchaErrorMessage(error.message));
      else if (confirmationRequired) setNeedsConfirmation(true);
      else navigate("/dashboard");
    } finally {
      setCaptchaToken(null);
      setCaptchaReset((value) => value + 1);
      setLoading(false);
    }
  };

  if (needsConfirmation) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
        <Card className="w-full max-w-md shadow-xl">
          <CardHeader className="text-center">
            <CardTitle>Check your email</CardTitle>
            <CardDescription>We sent an account confirmation link to {email}. Confirm your email before signing in.</CardDescription>
          </CardHeader>
          <CardContent className="text-center">
            <Link to="/auth/login" className="font-medium text-orange-600 hover:underline">Return to sign in</Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-md shadow-2xl">
        <CardHeader className="text-center">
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
                  placeholder="your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-8"
                  required
                />
              </div>
              <p className="text-xs text-muted-foreground">
                We’ll send an email confirmation link before your account is activated.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="register-password">Password</Label>
              <PasswordInput id="register-password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
              <p className="text-xs text-muted-foreground">Use at least 8 characters.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="register-confirm-password">Confirm password</Label>
              <PasswordInput id="register-confirm-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="registered-country">Country</Label>
              <Input id="registered-country" name="country-name" autoComplete="country-name" placeholder="Nigeria, United States, etc." value={countryName} onChange={(event) => setCountryName(event.target.value)} required />
              <p className="text-xs text-muted-foreground">Your wallet currency is based on this country. Nigeria uses NGN; other countries use USD.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="referral-code">Affiliate code (optional)</Label>
              <Input id="referral-code" autoComplete="off" maxLength={32} value={referralCode} onChange={(event) => setReferralCode(event.target.value.toUpperCase())} />
              {referralError && <p role="alert" className="text-sm text-destructive">{referralError}</p>}
            </div>
            <TurnstileWidget
              resetSignal={captchaReset}
              onToken={setCaptchaToken}
              onExpired={() => setAuthError("Security verification expired. Please try again.")}
            />
            {authError && <p role="alert" className="text-sm text-destructive">{authError}</p>}
            <Button type="submit" className="w-full py-3" disabled={loading || !captchaToken}>
              {loading ? "Sending sign-in link…" : "Create account"}
            </Button>
          </form>

          <div className="mt-5 space-y-3">
            {referralCode.trim() && <p className="text-xs text-muted-foreground">Use email registration to apply an affiliate code.</p>}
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
            Have an existing email-link account? Sign in with an email link, then set a password from your Profile.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
