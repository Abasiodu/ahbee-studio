import { createHmac, timingSafeEqual } from "node:crypto";
import { createError, getRequestURL } from "nitro/h3";
import { getServiceClient } from "./gsc";

export const PAYSTACK_PROVIDER = "paystack";
export const PAYSTACK_API_BASE = "https://api.paystack.co";

// NGN pricing in kobo (100 kobo = ₦1)
// Growth: ₦15,000/month (~$10)
// Business Pro: ₦22,500/month (~$15)
export const PLANS = {
  growth: {
    key: "growth" as const,
    name: "Growth",
    amountKobo: 1500000, // ₦15,000
    interval: "monthly" as const,
  },
  business_pro: {
    key: "business_pro" as const,
    name: "Business Pro",
    amountKobo: 2250000, // ₦22,500
    interval: "monthly" as const,
  },
} as const;

export type PlanKey = keyof typeof PLANS;

export function planKeyFromAmountKobo(amountKobo: number | null | undefined): PlanKey | null {
  if (!amountKobo) return null;
  if (amountKobo === PLANS.growth.amountKobo) return "growth";
  if (amountKobo === PLANS.business_pro.amountKobo) return "business_pro";
  return null;
}

export function getPaystackConfig() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  const webhookSecret = process.env.PAYSTACK_WEBHOOK_SECRET;
  if (!secretKey) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Paystack is not configured on the server. Set PAYSTACK_SECRET_KEY environment variable.",
    });
  }
  return { secretKey, webhookSecret: webhookSecret || "" };
}

export async function paystackFetch(path: string, init: RequestInit = {}): Promise<any> {
  const { secretKey } = getPaystackConfig();
  const res = await fetch(`${PAYSTACK_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.message || `Paystack API error (${res.status})`;
    throw createError({ statusCode: 502, statusMessage: detail });
  }
  return data;
}

/**
 * Verify a Paystack webhook signature.
 * Paystack sends "x-paystack-signature" header = HMAC SHA512 of raw body with webhook secret.
 */
export function verifyPaystackSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signatureHeader, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function mapPaystackStatus(status: string | null | undefined): string {
  switch ((status || "").toLowerCase()) {
    case "active":
      return "active";
    case "past_due":
      return "past_due";
    case "disabled":
    case "canceled":
    case "expired":
      return "canceled";
    default:
      return "inactive";
  }
}

export function isPremiumActive(row: any): boolean {
  if (!row) return false;
  const status = String(row.status || "").toLowerCase();
  if (status !== "active" && status !== "past_due") return false;
  if (!row.current_period_end) return status === "active";
  return new Date(row.current_period_end).getTime() > Date.now();
}

export async function getSubscriptionRow(userId: string) {
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return data;
}

export async function findUserIdByPaystackCustomer(customerCode: string | null | undefined) {
  if (!customerCode) return null;
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("provider_customer_id", customerCode)
    .maybeSingle();
  return data?.user_id || null;
}

export async function findUserIdByPaystackSubscription(subscriptionCode: string | null | undefined) {
  if (!subscriptionCode) return null;
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("provider_subscription_id", subscriptionCode)
    .maybeSingle();
  return data?.user_id || null;
}

export async function upsertSubscriptionFromPaystack(params: {
  userId: string;
  planKey: PlanKey;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  status?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
}) {
  const {
    userId,
    planKey,
    paystackCustomerCode = null,
    paystackSubscriptionCode = null,
    status = "active",
    currentPeriodStart = null,
    currentPeriodEnd = null,
    cancelAtPeriodEnd = false,
  } = params;
  const supabase = getServiceClient();

  const payload: Record<string, any> = {
    user_id: userId,
    plan: planKey,
    status: mapPaystackStatus(status),
    provider: PAYSTACK_PROVIDER,
    provider_customer_id: paystackCustomerCode,
    provider_subscription_id: paystackSubscriptionCode,
    current_period_start: currentPeriodStart,
    current_period_end: currentPeriodEnd,
    cancel_at_period_end: cancelAtPeriodEnd,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("subscriptions")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return data;
}

export async function recordBillingFromTransaction(params: {
  userId: string;
  transaction: any;
}) {
  const { userId, transaction: tx } = params;
  if (!tx?.reference) return null;
  const supabase = getServiceClient();

  const amountKobo = typeof tx.amount === "number" ? tx.amount : null;
  const currency = tx.currency || "NGN";
  const status = tx.status || null;
  const description = tx.description || "Subscription payment";
  const invoiceUrl = tx.invoice_url || null;
  const issuedAt = tx.paid_at || tx.created_at || null;

  const payload = {
    user_id: userId,
    provider: PAYSTACK_PROVIDER,
    provider_invoice_id: tx.reference,
    amount_cents: amountKobo ? Math.round(amountKobo / 100) : null,
    currency,
    status,
    description,
    invoice_url: invoiceUrl,
    issued_at: issuedAt,
  };

  const { data, error } = await supabase
    .from("billing_history")
    .upsert(payload, { onConflict: "provider_invoice_id" })
    .select("*")
    .single();
  if (error) {
    if (String(error.message || "").includes("duplicate") || error.code === "23505") {
      return null;
    }
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return data;
}

export async function claimWebhookEvent(params: {
  eventId: string;
  eventType: string;
  paystackSubscriptionCode?: string | null;
  paystackTransactionReference?: string | null;
  paystackCustomerCode?: string | null;
  userId?: string | null;
}): Promise<boolean> {
  const supabase = getServiceClient();
  const { error } = await supabase.from("paystack_webhook_events").insert({
    event_id: params.eventId,
    event_type: params.eventType,
    subscription_id: params.paystackSubscriptionCode || null,
    transaction_id: params.paystackTransactionReference || null,
    user_id: params.userId || null,
  });
  if (error) {
    if (error.code === "23505") return false; // already processed
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return true;
}
