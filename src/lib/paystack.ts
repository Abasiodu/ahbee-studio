import { getFreshAccessToken } from "@/lib/supabase";

export type PlanKey = "growth" | "business_pro";

/**
 * Hosted Paystack payment links. Checkout redirects straight to these
 * pages, so opening checkout never requires Paystack API credentials
 * on the server. Subscription activation after payment is still
 * confirmed server-side by the existing verify/webhook flow.
 */
export const HOSTED_PAYSTACK_LINKS: Record<PlanKey, string> = {
  growth: "https://paystack.shop/pay/0t29g2whbh",
  business_pro: "https://paystack.shop/pay/1mubyrn-tr",
};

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

export async function startPaystackCheckout(plan: PlanKey): Promise<string> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch("/api/billing/paystack/checkout", {
      method: "POST",
      headers: await authHeaders(forceRefresh),
      body: JSON.stringify({ plan }),
    });
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) await parseError(res);
  const data = await res.json();
  if (!data.authorizationUrl) {
    throw new Error("Paystack did not return a checkout URL. Please try again.");
  }
  return data.authorizationUrl as string;
}

export async function getBillingStatus(): Promise<BillingStatus> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch("/api/billing/paystack/status", {
      headers: await authHeaders(forceRefresh),
    });
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function cancelPaystackSubscription(): Promise<void> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch("/api/billing/paystack/cancel", {
      method: "POST",
      headers: await authHeaders(forceRefresh),
      body: JSON.stringify({}),
    });
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) await parseError(res);
}
