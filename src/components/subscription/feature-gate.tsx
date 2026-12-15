"use client";

import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Lock, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSubscription } from "@/hooks/useSubscription";
import {
  FEATURE_LABELS,
  PLAN_LABELS,
  PLAN_PRICES,
  requiredPlanForFeature,
  type FeatureKey,
} from "@/lib/plans";

type FeatureGateProps = {
  feature: FeatureKey;
  title?: string;
  description?: string;
  children: ReactNode;
};

/**
 * Renders children only when the user's plan includes the feature.
 * Otherwise shows an upgrade prompt naming the required plan.
 * (Server routes and RLS enforce the same rules independently.)
 */
export function FeatureGate({ feature, title, description, children }: FeatureGateProps) {
  const { plan, loading, hasFeature } = useSubscription();

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
      </div>
    );
  }

  if (hasFeature(feature)) {
    return <>{children}</>;
  }

  const required = requiredPlanForFeature(feature);
  const featureLabel = FEATURE_LABELS[feature];

  return (
    <div className="mx-auto max-w-xl py-10">
      <Card className="border-orange-500/40">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-orange-500/10">
            <Lock className="h-6 w-6 text-orange-500" />
          </div>
          <CardTitle>{title || featureLabel}</CardTitle>
          <CardDescription>
            {description ||
              `${featureLabel} is available on the ${PLAN_LABELS[required]} plan (${PLAN_PRICES[required]}/month). You are currently on the ${PLAN_LABELS[plan]} plan.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-3">
          <Button asChild className="w-full sm:w-auto">
            <Link to="/pricing">
              <Sparkles className="mr-2 h-4 w-4" />
              Upgrade to {PLAN_LABELS[required]} ({PLAN_PRICES[required]}/month)
            </Link>
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Secure checkout by Paystack. Your plan activates only after Paystack confirms payment.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
