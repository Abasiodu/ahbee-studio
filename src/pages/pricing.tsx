"use client";

import { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { startCheckout, type PlanKey } from "@/lib/billing";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Check,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Building2,
  Rocket,
} from "lucide-react";

type PlanDef = {
  key: PlanKey;
  name: string;
  price: string;
  period: string;
  description: string;
  icon: any;
  features: string[];
  highlighted?: boolean;
};

const PLANS: PlanDef[] = [
  {
    key: "growth",
    name: "Growth",
    price: "$10",
    period: "/month",
    description: "For freelancers and small agencies getting started with AI marketing.",
    icon: Rocket,
    features: [
      "AI Marketing Assistant",
      "AI Content Generator",
      "SEO Audit tool",
      "Client Management",
      "Website Builder",
      "Email Marketing drafts",
      "Marketing Reports",
    ],
  },
  {
    key: "business_pro",
    name: "Business Pro",
    price: "$15",
    period: "/month",
    description: "Everything in Growth, plus premium visibility for your agency.",
    icon: Building2,
    highlighted: true,
    features: [
      "Everything in Growth",
      "Ah Bee Brand Spotlight",
      "Priority support",
      "Advanced integrations",
    ],
  },
];

export default function PricingPage() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();

  const [currentPlan, setCurrentPlan] = useState<string | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [busyPlan, setBusyPlan] = useState<PlanKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkoutSuccess] = useState(
    () => searchParams.get("checkout") === "success"
  );

  useEffect(() => {
    if (!user) {
      setLoadingPlan(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("subscriptions")
        .select("plan, status")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!cancelled) {
        setCurrentPlan(data?.plan ?? null);
        setLoadingPlan(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleCheckout = async (plan: PlanKey) => {
    setError(null);
    if (!isAuthenticated) {
      navigate("/auth/login");
      return;
    }
    setBusyPlan(plan);
    try {
      const url = await startCheckout(plan);
      window.location.href = url;
    } catch (err: any) {
      setBusyPlan(null);
      setError(err?.message || "Could not start checkout. Please try again.");
      toast({
        title: "Checkout failed",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">Simple, agency-friendly pricing</h1>
        <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
          Start free. Upgrade when you need more power — payments are processed securely
          by Paddle, and your plan activates automatically once payment is confirmed.
        </p>
      </div>

      {checkoutSuccess && (
        <div className="flex items-start gap-3 rounded-lg border border-green-500/40 bg-green-500/10 p-4 text-sm text-green-700 dark:text-green-400">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Payment received — thank you!</p>
            <p className="mt-0.5">
              Paddle is confirming your subscription now. Your plan will appear here and
              in Settings within a few seconds. If it doesn&apos;t show up, refresh this
              page in a moment.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {PLANS.map((plan) => {
          const isCurrent = currentPlan === plan.key;
          const busy = busyPlan === plan.key;
          return (
            <Card
              key={plan.key}
              className={
                plan.highlighted
                  ? "relative border-orange-500/60 shadow-lg"
                  : "relative"
              }
            >
              {plan.highlighted && (
                <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 bg-orange-500 text-white hover:bg-orange-500">
                  <Sparkles className="mr-1 h-3 w-3" /> Most popular
                </Badge>
              )}
              <CardHeader>
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-500/10 text-orange-500">
                    <plan.icon className="h-5 w-5" />
                  </div>
                  <CardTitle>{plan.name}</CardTitle>
                </div>
                <CardDescription>{plan.description}</CardDescription>
                <div className="pt-2">
                  <span className="text-4xl font-bold">{plan.price}</span>
                  <span className="text-muted-foreground">{plan.period}</span>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
              <CardFooter>
                {isCurrent ? (
                  <Button className="w-full" disabled variant="secondary">
                    <Check className="mr-2 h-4 w-4" /> Current plan
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    variant={plan.highlighted ? "default" : "outline"}
                    onClick={() => handleCheckout(plan.key)}
                    disabled={busy || loadingPlan}
                  >
                    {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {busy
                      ? "Opening secure checkout…"
                      : isAuthenticated
                        ? `Subscribe to ${plan.name}`
                        : "Sign in to subscribe"}
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Free</CardTitle>
          <CardDescription>
            Explore Ahbee AI with core tools. Upgrade any time from this page or from
            Settings → Subscription &amp; billing.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {currentPlan === "free" || currentPlan === null
              ? "You are currently on the Free plan."
              : `Your current plan: ${currentPlan === "business_pro" ? "Business Pro" : "Growth"}.`}
          </p>
          <Button variant="outline" asChild>
            <Link to="/settings">Manage subscription</Link>
          </Button>
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        Payments are processed securely by Paddle. Sandbox mode is active — no real
        charges are made. Your plan activates only after Paddle confirms payment via
        webhook.
      </p>
    </div>
  );
}
