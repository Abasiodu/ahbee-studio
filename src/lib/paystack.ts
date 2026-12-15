import { getFreshAccessToken } from "@/lib/supabase";

export type PlanKey = "growth" | "business_pro";

/**
 * Paystack hosted payment links (legacy).
 *
 * Checkout no longer uses these: hosted payment pages only ever show the
 * banks/channels configured on that page in the Paystack dashboard, which
 * made checkout look limited to a few banks. All checkout buttons now go
 * through startPaystackCheckout() below, which initializes the transaction
 * on the server with EVERY Paystack channel (card, bank, USSD, QR, mobile
 * money, bank transfer, EFT) so customers see all banks.
 *
 * Kept only as a fallback reference — do not wire new buttons to these.
 */
export const HOSTED_PAYSTACK_LINKS: Record<PlanKey, string> = {
  growth: "https://paystack.shop/pay/ldagtt20mb",
  business_pro: "https://paystack.shop/pay/9jlzci12kd",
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
