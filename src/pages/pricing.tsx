"use client";

import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getBillingStatus, verifyPaystackPayment } from "@/lib/billing";
import { startPaystackCheckout, type PlanKey as PaystackPlanKey } from "@/lib/paystack";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Check,
  Sparkles,
  Building2,
  Rocket,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { PLAN_FEATURES, PLAN_PRICES, FREE_AI_MONTHLY_LIMIT } from "@/lib/plans";

type PlanDef = {
  key: PaystackPlanKey;
  name: string;
  price: string;
  period: string;
  description: string;
  icon: any;
  features: string[];
  highlighted?: boolean;
};

// Exact Ahbee AI subscription structure — do not move features between plans.
const PLANS: PlanDef[] = [
  {
    key: "growth",
    name: "Growth",
    price: "$5",
    period: "/month",
    description: "Everything in Free, plus premium marketing tools.",
    icon: Rocket,
    features: ["Everything in Free", ...PLAN_FEATURES.growth],
  },
  {
    key: "business_pro",
    name: "Business Pro",
    price: "$10",
    period: "/month",
    description: "Everything in Free and Growth, plus SEO and visibility tools.",
    icon: Building2,
    highlighted: true,
    features: PLAN_FEATURES.business_pro,
  },
];

export default function PricingPage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentPlan, setCurrentPlan] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<PaystackPlanKey | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const checkoutLockRef = useRef(false);
  const checkoutPopupRef = useRef<Window | null>(null);
  const checkoutMonitorRef = useRef<number | null>(null);

  const checkoutResult = searchParams.get("checkout");
  const paymentReference = searchParams.get("reference") || searchParams.get("trxref");

  useEffect(() => {
    if (checkoutResult !== "callback" || !paymentReference || !isAuthenticated) return;
    let cancelled = false;
    void verifyPaystackPayment(paymentReference).then(() => {
      if (!cancelled) navigate("/pricing?checkout=success", { replace: true });
    }).catch(() => {
      if (!cancelled) navigate("/pricing?checkout=failed", { replace: true });
    });
    return () => { cancelled = true; };
  }, [checkoutResult, isAuthenticated, navigate, paymentReference]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    setStatusLoading(true);
    const refreshStatus = () => getBillingStatus().then((s) => {
      if (!cancelled) setCurrentPlan(s.plan);
      return s;
    }).catch(() => {
      if (!cancelled) setCurrentPlan(null);
      return null;
    });
    void refreshStatus().finally(() => {
      if (!cancelled) setStatusLoading(false);
    });
    if (checkoutResult === "success") {
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        void refreshStatus().then((status) => {
          if (status?.isPremium || attempts >= 12) window.clearInterval(timer);
        });
      }, 1500);
      return () => { cancelled = true; window.clearInterval(timer); };
    }
    return () => { cancelled = true; };
  }, [checkoutResult, isAuthenticated]);

  const handlePaystackCheckout = async (plan: PaystackPlanKey) => {
    if (!isAuthenticated) {
      navigate("/auth/login");
      return;
    }
    if (checkoutLockRef.current) return;
    checkoutLockRef.current = true;
    setCheckoutError(null);
    setCheckoutPlan(plan);
    const popup = window.open("about:blank", "_blank", "popup,width=520,height=760");
    checkoutPopupRef.current = popup;
    try {
      const authorizationUrl = await startPaystackCheckout(plan);
      if (!popup) {
        window.location.assign(authorizationUrl);
        return;
      }
      popup.location.href = authorizationUrl;
      checkoutMonitorRef.current = window.setInterval(() => {
        if (popup.closed) {
          if (checkoutMonitorRef.current !== null) window.clearInterval(checkoutMonitorRef.current);
          checkoutMonitorRef.current = null;
          checkoutPopupRef.current = null;
          checkoutLockRef.current = false;
          setCheckoutPlan(null);
          void getBillingStatus().then((status) => setCurrentPlan(status.plan)).catch(() => undefined);
          return;
        }
        try {
          const callbackUrl = new URL(popup.location.href);
          if (callbackUrl.origin !== window.location.origin || callbackUrl.pathname !== "/pricing") return;
          const result = callbackUrl.searchParams.get("checkout");
          if (result !== "success" && result !== "failed") return;
          if (checkoutMonitorRef.current !== null) window.clearInterval(checkoutMonitorRef.current);
          checkoutMonitorRef.current = null;
          checkoutPopupRef.current = null;
          popup.close();
          checkoutLockRef.current = false;
          setCheckoutPlan(null);
          navigate(`/pricing?checkout=${result}`, { replace: true });
          if (result === "success") {
            void getBillingStatus().then((status) => setCurrentPlan(status.plan)).catch(() => undefined);
          }
        } catch {
          return;
        }
      }, 500);
    } catch (error) {
      if (popup && !popup.closed) popup.close();
      checkoutPopupRef.current = null;
      checkoutLockRef.current = false;
      setCheckoutError(error instanceof Error ? error.message : "Could not start Paystack checkout.");
      setCheckoutPlan(null);
    }
  };

  useEffect(() => {
    const restoreCheckoutState = () => {
      if (checkoutPopupRef.current) return;
      checkoutLockRef.current = false;
      setCheckoutPlan(null);
    };
    window.addEventListener("pageshow", restoreCheckoutState);
    return () => {
      window.removeEventListener("pageshow", restoreCheckoutState);
      if (checkoutMonitorRef.current !== null) window.clearInterval(checkoutMonitorRef.current);
      checkoutPopupRef.current?.close();
    };
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-8 py-4">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">Simple, agency-friendly pricing</h1>
        <p className="mx-auto mt-2 max-w-2xl text-muted-foreground">
          Start free. Upgrade when you need more power. Use your confirmed Ahbee AI account email at Paystack checkout so we can match your payment. Your plan activates only after Paystack verifies it.
        </p>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">Paystack shows the payment methods available for your account and transaction.</p>
      </div>

      {checkoutResult === "success" && (
        <div className="flex items-start gap-3 rounded-lg border border-green-500/40 bg-green-500/10 p-4 text-sm text-green-700 dark:text-green-400" role="status">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="font-semibold">Payment successful! Your subscription is now active.</p>
        </div>
      )}
      {checkoutResult === "failed" && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            We could not confirm that payment, so your plan has not changed and no
            subscription was activated. If you were charged, please contact support
            with your Paystack receipt and we will reconcile it right away.
          </p>
        </div>
      )}
      {checkoutResult === "cancelled" && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            Checkout was cancelled before payment completed. No charge was made and your
            plan is unchanged. You can try again whenever you are ready.
          </p>
        </div>
      )}
      {checkoutError && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{checkoutError}</p>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        {/* Free */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-orange-500" /> Free
            </CardTitle>
            <CardDescription>Explore Ahbee AI with core tools.</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <p className="text-3xl font-bold">
              $0<span className="text-base font-normal text-muted-foreground">/month</span>
            </p>
            <ul className="mt-4 space-y-2 text-sm">
              {PLAN_FEATURES.free.map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
                  <span>
                    {f}
                    {f === "Limited AI usage"
                      ? ` (${FREE_AI_MONTHLY_LIMIT} AI generations/month)`
                      : ""}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
          <CardFooter>
            {currentPlan === "free" || currentPlan === null ? (
              <Badge variant="secondary" className="w-full justify-center py-2">
                Current plan
              </Badge>
            ) : (
              <Button variant="outline" className="w-full" disabled>
                Free plan
              </Button>
            )}
          </CardFooter>
        </Card>

        {PLANS.map((plan) => {
          const isCurrent = currentPlan === plan.key;
          return (
            <Card
              key={plan.key}
              className={
                plan.highlighted
                  ? "flex flex-col border-orange-500/60 shadow-lg shadow-orange-500/10"
                  : "flex flex-col"
              }
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <plan.icon className="h-5 w-5 text-orange-500" /> {plan.name}
                  </CardTitle>
                  {plan.highlighted && <Badge>Most popular</Badge>}
                </div>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="text-3xl font-bold">
                  {plan.price}
                  <span className="text-base font-normal text-muted-foreground">
                    {plan.period}
                  </span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {PLAN_PRICES[plan.key]}/month billed via Paystack
                </p>
                <ul className="mt-4 space-y-2 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
              <CardFooter>
                {isCurrent ? (
                  <Badge variant="secondary" className="w-full justify-center py-2">
                    Current plan
                  </Badge>
                ) : (
                  <Button
                    className="w-full"
                    disabled={authLoading || statusLoading || checkoutPlan !== null}
                    onClick={() => handlePaystackCheckout(plan.key)}
                  >
                    {checkoutPlan === plan.key ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Opening Paystack checkout...
                      </>
                    ) : isAuthenticated ? (
                      `Checkout with Paystack (${plan.price}/mo)`
                    ) : (
                      "Sign in to upgrade"
                    )}
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Secure checkout by Paystack. By subscribing you agree to our{" "}
        <Link to="/terms" className="text-orange-600 hover:text-orange-500 underline underline-offset-2">
          Terms of Service
        </Link>
        ,{" "}
        <Link to="/privacy-policy" className="text-orange-600 hover:text-orange-500 underline underline-offset-2">
          Privacy Policy
        </Link>{" "}
        and{" "}
        <Link to="/refund-policy" className="text-orange-600 hover:text-orange-500 underline underline-offset-2">
          Refund Policy
        </Link>
        .
      </p>
    </div>
  );
}
