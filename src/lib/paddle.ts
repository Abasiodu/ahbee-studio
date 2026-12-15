import { getFreshAccessToken } from "@/lib/supabase";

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

async function authHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const token = await getFreshAccessToken(forceRefresh);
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

export async function startPaddleCheckout(plan: PlanKey): Promise<string> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch("/api/billing/paddle/checkout", {
      method: "POST",
      headers: await authHeaders(forceRefresh),
      body: JSON.stringify({ plan }),
    });
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) await parseError(res);
  const data = await res.json();
  if (!data.checkoutUrl) {
    throw new Error("Paddle did not return a checkout URL. Please try again.");
  }
  return data.checkoutUrl as string;
}

export async function getBillingStatus(): Promise<BillingStatus> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch("/api/billing/paddle/status", {
      headers: await authHeaders(forceRefresh),
    });
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function cancelPaddleSubscription(): Promise<void> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch("/api/billing/paddle/cancel", {
      method: "POST",
      headers: await authHeaders(forceRefresh),
      body: JSON.stringify({}),
    });
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) await parseError(res);
}
