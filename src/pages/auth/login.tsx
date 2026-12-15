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
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Mail, Lock, ArrowRight, MailOpen } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const navigate = useNavigate();
  const { signIn, signInWithGoogle, signInWithOtp } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await signIn(email, password);
    setLoading(false);
    if (!error) {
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
            <Button
              type="submit"
              className="w-full py-3"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          <div className="mt-5 space-y-3">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span>or continue with</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full py-3"
              disabled={googleLoading}
              onClick={async () => {
                setGoogleLoading(true);
                await signInWithGoogle();
                setGoogleLoading(false);
              }}
            >
              {googleLoading ? "Opening Google..." : "Continue with Google"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={linkSent || !email.trim()}
              onClick={async () => {
                const { error } = await signInWithOtp(email.trim());
                if (!error) setLinkSent(true);
              }}
            >
              {linkSent ? "Sign in link sent. Check your email." : "Email me a sign in link instead"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Type your email above first if you want the email link option.
            </p>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground text-center">
            Don't have an account?{" "}
            <Link to="/auth/register" className="text-orange-600 hover:text-orange-500 font-medium">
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