"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const { user, loading: authLoading } = useAuth();
  const [plan, setPlan] = useState<PlanTier>("free");
  const [status, setStatus] = useState<string>("inactive");
  const [isPremium, setIsPremium] = useState(false);
  const [currentPeriodEnd, setCurrentPeriodEnd] = useState<string | null>(null);
  const [cancelAtPeriodEnd, setCancelAtPeriodEnd] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);
  const userId = user?.id ?? null;

  const refresh = useCallback(() => {
    if (!userId) {
      setPlan("free");
      setStatus("inactive");
      setIsPremium(false);
      setCurrentPeriodEnd(null);
      setCancelAtPeriodEnd(false);
      setLoadedUserId(null);
      setError(null);
      requestRef.current = null;
      return Promise.resolve();
    }
    if (requestRef.current?.userId === userId) return requestRef.current.promise;

    const promise = (async () => {
      try {
        const s = await getBillingStatus();
        if (requestRef.current?.promise !== promise) return;
        const statusLower = String(s.status || "").toLowerCase();
        const active =
          Boolean(s.isPremium) &&
          (statusLower === "active" || statusLower === "past_due") &&
          (!s.currentPeriodEnd || new Date(s.currentPeriodEnd).getTime() > Date.now());
        setPlan(active ? normalizePlan(s.plan) : "free");
        setStatus(s.status || "inactive");
        setIsPremium(active);
        setCurrentPeriodEnd(s.currentPeriodEnd || null);
        setCancelAtPeriodEnd(Boolean(s.cancelAtPeriodEnd));
        setLoadedUserId(userId);
        setError(null);
      } catch (err: any) {
        if (requestRef.current?.promise !== promise) return;
        setPlan("free");
        setStatus("inactive");
        setIsPremium(false);
        setCurrentPeriodEnd(null);
        setCancelAtPeriodEnd(false);
        setLoadedUserId(userId);
        setError(err?.message || "Could not load your subscription.");
      } finally {
        if (requestRef.current?.promise === promise) requestRef.current = null;
      }
    })();
    requestRef.current = { userId, promise };
    return promise;
  }, [userId]);

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      void refresh();
      return;
    }
    if (loadedUserId !== userId) {
      setPlan("free");
      setStatus("inactive");
      setIsPremium(false);
      setCurrentPeriodEnd(null);
      setCancelAtPeriodEnd(false);
      setError(null);
      void refresh();
    }
  }, [authLoading, userId, loadedUserId, refresh]);

  useEffect(() => {
    if (authLoading || !userId) return;
    const interval = window.setInterval(() => { void refresh(); }, 15000);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [authLoading, userId, refresh]);

  return {
    plan,
    status,
    isPremium,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    loading: authLoading || (!!userId && loadedUserId !== userId),
    error,
    refresh,
    hasFeature: useCallback((feature: FeatureKey) => hasFeature(plan, feature), [plan]),
    hasPlanAtLeast: useCallback((minimum: PlanTier) => hasPlanAtLeast(plan, minimum), [plan]),
    requiredPlanForFeature,
  };
}
