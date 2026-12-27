"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { getBillingStatus } from "@/lib/billing";
import {
  normalizePlan,
  hasFeature,
  hasPlanAtLeast,
  requiredPlanForFeature,
  type FeatureKey,
  type PlanTier,
} from "@/lib/plans";

export type SubscriptionState = {
  plan: PlanTier;
  status: string;
  isPremium: boolean;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  hasFeature: (feature: FeatureKey) => boolean;
  hasPlanAtLeast: (minimum: PlanTier) => boolean;
  requiredPlanForFeature: (feature: FeatureKey) => PlanTier;
};

export function useSubscription(): SubscriptionState {
  const { user } = useAuth();
  const [plan, setPlan] = useState<PlanTier>("free");
  const [status, setStatus] = useState<string>("inactive");
  const [isPremium, setIsPremium] = useState(false);
  const [currentPeriodEnd, setCurrentPeriodEnd] = useState<string | null>(null);
  const [cancelAtPeriodEnd, setCancelAtPeriodEnd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setPlan("free");
      setStatus("inactive");
      setIsPremium(false);
      setCurrentPeriodEnd(null);
      setCancelAtPeriodEnd(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const s = await getBillingStatus();
      // Server already resolves expired/inactive rows to Free; the client
      // re-checks the period end so a stale response can never unlock premium.
      // past_due keeps access until the paid period ends while payment is retried.
      const statusLower = String(s.status || "").toLowerCase();
      const active =
        Boolean(s.isPremium) &&
        (statusLower === "active" || statusLower === "past_due") &&
        (!s.currentPeriodEnd || new Date(s.currentPeriodEnd).getTime() > Date.now());
      setPlan(active ? normalizePlan(s.plan) : "free");
      setStatus(s.status);
      setIsPremium(active);
      setCurrentPeriodEnd(s.currentPeriodEnd);
      setCancelAtPeriodEnd(Boolean(s.cancelAtPeriodEnd));
      setError(null);
    } catch (err: any) {
      // Fail closed: unknown plan = Free, so premium features stay locked.
      setPlan("free");
      setIsPremium(false);
      setError(err?.message || "Could not load your subscription.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    if (!user) return;
    const interval = window.setInterval(() => { void refresh(); }, 15000);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, user]);

  return {
    plan,
    status,
    isPremium,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    loading,
    error,
    refresh,
    hasFeature: useCallback(
      (feature: FeatureKey) => hasFeature(plan, feature),
      [plan]
    ),
    hasPlanAtLeast: useCallback(
      (minimum: PlanTier) => hasPlanAtLeast(plan, minimum),
      [plan]
    ),
    requiredPlanForFeature,
  };
}
