import { supabase } from "@/lib/supabase";

export type PlanKey = "growth" | "business_pro";

export type BillingStatus = {
  plan: string;
  status: string;
  provider: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  isPremium: boolean;
};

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

export async function startPaystackCheckout(plan: PlanKey): Promise<string> {
  const res = await fetch("/api/billing/paystack/checkout", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) await parseError(res);
  const data = await res.json();
  if (!data.authorizationUrl) {
    throw new Error("Paystack did not return a checkout URL. Please try again.");
  }
  return data.authorizationUrl as string;
}

export async function getBillingStatus(): Promise<BillingStatus> {
  const res = await fetch("/api/billing/paystack/status", {
    headers: await authHeaders(),
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function cancelPaystackSubscription(): Promise<void> {
  const res = await fetch("/api/billing/paystack/cancel", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) await parseError(res);
}
