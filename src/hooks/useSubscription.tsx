"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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

const SubscriptionContext = createContext<SubscriptionState | null>(null);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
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

  const hasPlan = useCallback((minimum: PlanTier) => hasPlanAtLeast(plan, minimum), [plan]);
  const hasFeatureForPlan = useCallback((feature: FeatureKey) => hasFeature(plan, feature), [plan]);
  const loading = authLoading || (!!userId && loadedUserId !== userId);
  const value = useMemo<SubscriptionState>(() => ({
    plan,
    status,
    isPremium,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    loading,
    error,
    refresh,
    hasFeature: hasFeatureForPlan,
    hasPlanAtLeast: hasPlan,
    requiredPlanForFeature,
  }), [plan, status, isPremium, currentPeriodEnd, cancelAtPeriodEnd, loading, error, refresh, hasFeatureForPlan, hasPlan]);

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription(): SubscriptionState {
  const subscription = useContext(SubscriptionContext);
  if (!subscription) throw new Error("useSubscription must be used within SubscriptionProvider");
  return subscription;
}
