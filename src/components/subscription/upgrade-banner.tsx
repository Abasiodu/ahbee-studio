"use client";

import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSubscription } from "@/hooks/useSubscription";
import { PLAN_LABELS, PLAN_PRICES } from "@/lib/plans";

/**
 * Slim banner shown to Free users on pages they can still open
 * (e.g. Website Builder, Content Generator) pointing at Growth.
 */
export function UpgradeBanner() {
  const { plan, loading } = useSubscription();

  if (loading || plan !== "free") return null;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-orange-500/40 bg-orange-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" />
        <p className="text-sm">
          <span className="font-semibold">You are on the Free plan.</span>{" "}
          <span className="text-muted-foreground">
            Upgrade to Growth ({PLAN_PRICES.growth}/month) for premium email marketing, marketing
            integrations, connected accounts, the unified dashboard and the AI marketing assistant.
          </span>
        </p>
      </div>
      <Button asChild size="sm" className="shrink-0">
        <Link to="/pricing">Upgrade to {PLAN_LABELS.growth}</Link>
      </Button>
    </div>
  );
}
