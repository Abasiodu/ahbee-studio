"use client";

import { Badge } from "@/components/ui/badge";
import { useSubscription } from "@/hooks/useSubscription";
import { PLAN_LABELS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export function PlanBadge({ className }: { className?: string }) {
  const { plan, loading } = useSubscription();

  if (loading) {
    return (
      <Badge variant="secondary" className={cn("animate-pulse", className)}>
        …
      </Badge>
    );
  }

  if (plan === "business_pro") {
    return (
      <Badge className={cn("bg-orange-500 text-white hover:bg-orange-500/90", className)}>
        Business Pro
      </Badge>
    );
  }
  if (plan === "growth") {
    return <Badge className={cn("bg-blue-600 text-white hover:bg-blue-600/90", className)}>Growth</Badge>;
  }
  return (
    <Badge variant="secondary" className={className}>
      {PLAN_LABELS.free}
    </Badge>
  );
}
