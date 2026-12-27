import { createHmac, timingSafeEqual } from "node:crypto";
import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";

export const PAYSTACK_PROVIDER = "paystack";
export const PAYSTACK_API_BASE = "https://api.paystack.co";

/**
 * Every payment channel Paystack supports for NGN checkouts. Passing this
 * list explicitly on transaction initialization makes the hosted checkout
 * show ALL banks and methods (card, bank transfer, USSD, QR, mobile
 * money) instead of whatever subset the dashboard defaults to. Channels
 * Paystack has not enabled on the account are simply not shown.
 */
export const PAYSTACK_ALL_CHANNELS = [
  "card",
  "bank",
  "ussd",
  "qr",
  "mobile_money",
  "bank_transfer",
] as const;

// NGN amounts in kobo (100 kobo = ₦1).
// Growth: ₦7,500/month · Business Pro: ₦15,000/month
export const PLANS = {
  growth: {
    key: "growth" as const,
    name: "Growth",
    amountKobo: 750000, // ₦7,500
    currency: "NGN",
    interval: "monthly" as const,
  },
  business_pro: {
    key: "business_pro" as const,
    name: "Business Pro",
    amountKobo: 1500000, // ₦15,000
    currency: "NGN",
    interval: "monthly" as const,
  },
} as const;

export type PlanKey = keyof typeof PLANS;

export function planKeyFromAmountKobo(
  amountKobo: number | null | undefined
): PlanKey | null {
  if (!amountKobo) return null;
  if (amountKobo === PLANS.growth.amountKobo) return "growth";
  if (amountKobo === PLANS.business_pro.amountKobo) return "business_pro";
  return null;
}

export function planKeyFromPlanCode(
  code: string | null | undefined,
  known: Record<string, PlanKey>
): PlanKey | null {
  if (!code) return null;
  return known[code] ?? null;
}

export function getPaystackConfig() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY || process.env.NITRO_PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    throw createError({
      statusCode: 503,
      statusMessage:
          "Paystack is not configured on the server. Set PAYSTACK_SECRET_KEY environment variable.",
      });
    }
    // Paystack signs webhooks with the secret key itself (HMAC-SHA512 of the
    // raw body). PAYSTACK_WEBHOOK_SECRET is accepted as an alias if set.
    return {
      secretKey,
      keyMode: secretKey.startsWith("sk_live_") ? "live" : secretKey.startsWith("sk_test_") ? "test" : "unrecognized",
      webhookSecret: process.env.PAYSTACK_WEBHOOK_SECRET || secretKey,
    };
  }
  
  export async function paystackFetch(
    path: string,
  init: RequestInit = {}
): Promise<any> {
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
  if (!res.ok || data?.status === false) {
    const detail = data?.message || `Paystack API error (${res.status})`;
    const error = createError({ statusCode: 502, statusMessage: `Paystack rejected the request (${res.status}): ${detail}` });
    Object.assign(error, { paystackHttpStatus: res.status, paystackRejected: (res.status >= 400 && res.status < 500) || (res.ok && data?.status === false) });
    throw error;
  }
  return data;
}

/**
 * Verify a Paystack webhook signature against the RAW request body.
 * Header "x-paystack-signature" = HMAC-SHA512(rawBody, secretKey).
 * Tries the secret key first, then PAYSTACK_WEBHOOK_SECRET if set separately.
 */
export function verifyPaystackSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  if (!signatureHeader) return false;
  const { secretKey, webhookSecret } = getPaystackConfig();
  const secrets = [...new Set([secretKey, webhookSecret])];
  return secrets.some((secret) => {
    const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signatureHeader, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

/**
 * Deterministic unique ID per webhook delivery — this is what prevents
 * duplicate processing. Examples:
 *   charge.success:REF123:2026-01-01T...
 *   subscription.create:SUB_xxx:2026-01-01T...
 */
export function buildWebhookEventId(eventType: string, data: any): string {
  const ref =
    data?.reference ||
    data?.subscription?.subscription_code ||
    data?.subscription_code ||
    data?.id ||
    "";
  const stamp =
    data?.paid_at || data?.updated_at || data?.created_at || data?.next_payment_date || "";
  return `${eventType}:${ref}:${stamp}`;
}

export function mapPaystackStatus(status: string | null | undefined): string {
  switch ((status || "").toLowerCase()) {
    case "active":
      return "active";
    case "past_due":
    case "non-renewing":
      return "past_due";
    case "disabled":
    case "canceled":
    case "cancelled":
    case "expired":
    case "complete":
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

export async function findUserIdByPaystackCustomer(
  customerCode: string | null | undefined
) {
  if (!customerCode) return null;
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("paystack_customer_code", customerCode)
    .maybeSingle();
  if (data?.user_id) return data.user_id;
  // Fallback for rows written before the paystack_* columns existed.
  const { data: legacy } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("provider_customer_id", customerCode)
    .maybeSingle();
  return legacy?.user_id || null;
}

export async function findUserIdByPaystackSubscription(
  subscriptionCode: string | null | undefined
) {
  if (!subscriptionCode) return null;
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("paystack_subscription_code", subscriptionCode)
    .maybeSingle();
  if (data?.user_id) return data.user_id;
  const { data: legacy } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("provider_subscription_id", subscriptionCode)
    .maybeSingle();
  return legacy?.user_id || null;
}

/** All known Paystack Plan codes → plan keys (env vars + database). */
export async function getKnownPlanCodes(): Promise<Record<string, PlanKey>> {
  const known: Record<string, PlanKey> = {};
  if (process.env.PAYSTACK_GROWTH_PLAN_CODE) {
    known[process.env.PAYSTACK_GROWTH_PLAN_CODE] = "growth";
  }
  if (process.env.PAYSTACK_BUSINESS_PRO_PLAN_CODE) {
    known[process.env.PAYSTACK_BUSINESS_PRO_PLAN_CODE] = "business_pro";
  }
  try {
    const { data } = await getServiceClient()
      .from("paystack_plan_codes")
      .select("plan_key, plan_code");
    for (const row of data || []) {
      if (
        row.plan_code &&
        (row.plan_key === "growth" || row.plan_key === "business_pro")
      ) {
        known[row.plan_code] = row.plan_key;
      }
    }
  } catch {
    // Table may not exist before the migration runs; env codes still work.
  }
  return known;
}

/**
 * Returns the Paystack Plan code for a plan, creating the Plan only once.
 * Order: env var → our database → search Paystack's existing Plans → create.
 */
export async function ensurePaystackPlanCode(planKey: PlanKey): Promise<string> {
  const plan = PLANS[planKey];
  const envCode =
    planKey === "growth"
      ? process.env.PAYSTACK_GROWTH_PLAN_CODE
      : process.env.PAYSTACK_BUSINESS_PRO_PLAN_CODE;
  if (envCode) return envCode;

  const supabase = getServiceClient();
  const { data: stored } = await supabase
    .from("paystack_plan_codes")
    .select("plan_code")
    .eq("plan_key", planKey)
    .maybeSingle();
  if (stored?.plan_code) return stored.plan_code;

  const expectedName = `Ahbee AI ${plan.name} (monthly)`;

  // Reuse first: look for an identical Plan already on Paystack.
  const list = await paystackFetch("/plan?perPage=100");
  const existing = (list?.data || []).find(
    (p: any) =>
      p.name === expectedName &&
      Number(p.amount) === plan.amountKobo &&
      (p.currency || "NGN") === plan.currency &&
      p.interval === plan.interval
  );

  let code: string | null = existing?.plan_code || null;
  if (!code) {
    const created = await paystackFetch("/plan", {
      method: "POST",
      body: JSON.stringify({
        name: expectedName,
        amount: plan.amountKobo,
        interval: plan.interval,
        currency: plan.currency,
      }),
    });
    code = created?.data?.plan_code || null;
  }
  if (!code) {
    throw createError({ statusCode: 502, statusMessage: "Paystack did not return a plan code." });
  }

  // Remember it. If a concurrent request stored first, keep the stored code.
  const { data: saved, error } = await supabase
    .from("paystack_plan_codes")
    .upsert(
      { plan_key: planKey, plan_code: code, amount_kobo: plan.amountKobo, currency: plan.currency },
      { onConflict: "plan_key" }
    )
    .select("plan_code")
    .single();
  if (error) {
    const { data: again } = await supabase
      .from("paystack_plan_codes")
      .select("plan_code")
      .eq("plan_key", planKey)
      .maybeSingle();
    if (again?.plan_code) return again.plan_code;
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return saved?.plan_code || code;
}

export async function upsertSubscriptionFromPaystack(params: {
  userId: string;
  planKey: PlanKey;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackPlanCode?: string | null;
  status?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
}) {
  const supabase = getServiceClient();

  // Never wipe existing Paystack codes when a partial update arrives.
  const existing = await getSubscriptionRow(params.userId).catch(() => null);
  const customerCode = params.paystackCustomerCode ?? existing?.paystack_customer_code ?? null;
  const subscriptionCode =
    params.paystackSubscriptionCode ?? existing?.paystack_subscription_code ?? null;
  const planCode = params.paystackPlanCode ?? existing?.paystack_plan_code ?? null;

  const payload: Record<string, any> = {
    user_id: params.userId,
    plan: params.planKey,
    status: mapPaystackStatus(params.status ?? "active"),
    provider: PAYSTACK_PROVIDER,
    provider_customer_id: customerCode,
    provider_subscription_id: subscriptionCode,
    paystack_customer_code: customerCode,
    paystack_subscription_code: subscriptionCode,
    paystack_plan_code: planCode,
    paystack_status: params.status ?? null,
    current_period_start: params.currentPeriodStart ?? existing?.current_period_start ?? null,
    current_period_end: params.currentPeriodEnd ?? existing?.current_period_end ?? null,
    cancel_at_period_end: params.cancelAtPeriodEnd ?? false,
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

  const payload = {
    user_id: userId,
    provider: PAYSTACK_PROVIDER,
    provider_invoice_id: tx.reference,
    amount_cents: typeof tx.amount === "number" ? Math.round(tx.amount / 100) : null,
    currency: tx.currency || "NGN",
    status: tx.status || null,
    description: tx.description || "Subscription payment",
    invoice_url: tx.invoice_url || null,
    issued_at: tx.paid_at || tx.created_at || null,
  };

  const { data, error } = await supabase
    .from("billing_history")
    .upsert(payload, { onConflict: "provider,provider_invoice_id" })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return null; // already recorded
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return data;
}

/** Returns true if claimed now; false if this event was already processed. */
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
    customer_code: params.paystackCustomerCode || null,
    user_id: params.userId || null,
  });
  if (error) {
    if (error.code === "23505") return false; // already processed
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return true;
}
