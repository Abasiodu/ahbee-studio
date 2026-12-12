import { supabase } from "@/lib/supabase";

export type PlanKey = "growth" | "business_pro";

export type SubscriptionInfo = {
  plan: string;
  status: string;
  provider: string | null;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
} | null;

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

async function parseError(res: Response): Promise<never> {
  const data: any = await res.json().catch(() => null);
  throw new Error(
    data?.statusMessage || data?.message || `Request failed (HTTP ${res.status})`
  );
}

export async function startCheckout(plan: PlanKey): Promise<string> {
  const res = await fetch("/api/billing/paddle/checkout", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) await parseError(res);
  const data = await res.json();
  if (!data.checkoutUrl) throw new Error("Paddle did not return a checkout URL.");
  return data.checkoutUrl as string;
}

export async function openBillingPortal(): Promise<string> {
  const res = await fetch("/api/billing/paddle/portal", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) await parseError(res);
  const data = await res.json();
  if (!data.portalUrl) throw new Error("Paddle did not return a portal URL.");
  return data.portalUrl as string;
}

export async function cancelSubscription(): Promise<void> {
  const res = await fetch("/api/billing/paddle/cancel", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) await parseError(res);
}
