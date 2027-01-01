"use client";

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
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
import { MailOpen, ArrowLeft, Mail } from "lucide-react";
import { TurnstileWidget, captchaErrorMessage } from "@/components/turnstile-widget";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [requestError, setRequestError] = useState("");
  const navigate = useNavigate();
  const { resetPassword } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) { setRequestError("Please complete the security verification."); return; }
    setRequestError("");
    setLoading(true);
    try {
      const { error } = await resetPassword(email, captchaToken);
      if (!error) setSent(true);
      else setRequestError(captchaErrorMessage(error.message));
    } finally {
      setCaptchaToken(null);
      setCaptchaReset((value) => value + 1);
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md shadow-2xl">
          <CardHeader className="text-center">
            <div className="flex items-center justify-center gap-2 mb-4">
              <div className="w-10 h-10 rounded-lg bg-green-500 flex items-center justify-center">
                <MailOpen className="text-white" />
              </div>
              <span className="text-2xl font-bold tracking-tight">Ahbee AI</span>
            </div>
            <CardTitle>Check your email</CardTitle>
            <CardDescription>
              We've sent password reset instructions to your email address.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center py-8">
            <p className="text-sm text-muted-foreground mb-6">
              If you don't see the email, please check your spam folder.
            </p>
            <Button
              onClick={() => navigate("/auth/login")}
              className="w-full py-3"
            >
              Back to sign in
            </Button>
          </CardContent>
          <CardFooter className="flex flex-col gap-4">
            <p className="text-xs text-muted-foreground text-center">
              Developed by <a href="https://ahbeeagency.com" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Ahbee Agency</a>
            </p>
          </CardFooter>
        </Card>
      </div>
    );
  }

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
          <CardTitle>Reset your password</CardTitle>
          <CardDescription>
            Enter your email and we'll send you instructions to reset your password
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
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-8"
                  required
                />
              </div>
            </div>
            <TurnstileWidget
              resetSignal={captchaReset}
              onToken={setCaptchaToken}
              onExpired={() => setRequestError("Security verification expired. Please try again.")}
            />
            {requestError && <p role="alert" className="text-sm text-destructive">{requestError}</p>}
            <Button type="submit" className="w-full py-3" disabled={loading || !captchaToken}>
              {loading ? "Sending..." : "Send reset instructions"}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground text-center">
            Remember your password?{" "}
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