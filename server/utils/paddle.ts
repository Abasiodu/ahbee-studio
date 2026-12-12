import { createHmac, timingSafeEqual } from "node:crypto";
import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";

// ---------------------------------------------------------------------------
// Paddle Billing (Sandbox) — server-side only.
// The API key and webhook signing secret are read from server environment
// variables and must NEVER be exposed to the browser.
// ---------------------------------------------------------------------------

export const PADDLE_PROVIDER = "paddle";

export type PlanKey = "growth" | "business_pro";

export const PLAN_PRICES: Record<PlanKey, string> = {
  growth: "pri_01m9npn2nmzbfdnxb28fde4s3a",
  business_pro: "pri_01m9npqxkad4bz8tr284ns2s1r",
};

export const PRICE_TO_PLAN: Record<string, PlanKey> = Object.fromEntries(
  Object.entries(PLAN_PRICES).map(([plan, priceId]) => [priceId, plan as PlanKey])
);

export function isPaddleConfigured(): boolean {
  return Boolean(process.env.PADDLE_API_KEY && process.env.PADDLE_WEBHOOK_SECRET);
}

export function getPaddleConfig() {
  const apiKey = process.env.PADDLE_API_KEY;
  const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!apiKey || !webhookSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Paddle Billing is not configured on the server. Set PADDLE_API_KEY and PADDLE_WEBHOOK_SECRET environment variables.",
    });
  }
  return { apiKey, webhookSecret };
}

// Sandbox API base. Switch to https://api.paddle.com only for live mode.
export const PADDLE_API_BASE = "https://api.sandbox.paddle.com";

export async function paddleFetch(path: string, init?: RequestInit): Promise<any> {
  const { apiKey } = getPaddleConfig();
  const res = await fetch(`${PADDLE_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      data?.error?.message || data?.error?.detail || `Paddle API error (HTTP ${res.status})`;
    throw createError({ statusCode: 502, statusMessage: message });
  }
  return data?.data ?? data;
}

// ---------------------------------------------------------------------------
// Webhook signature verification (Paddle-Signature header, HMAC-SHA256 over
// "<timestamp>:<raw body>"). Verification MUST use the raw request body.
// ---------------------------------------------------------------------------

export function verifyPaddleSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader) return false;
  const parts = Object.fromEntries(
    signatureHeader.split(";").map((kv) => {
      const idx = kv.indexOf("=");
      return [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()];
    })
  );
  const ts = parts["ts"];
  const h1 = parts["h1"];
  if (!ts || !h1) return false;

  // Reject stale signatures (5 minute tolerance).
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) return false;

  const signedPayload = `${ts}:${rawBody}`;
  const expected = createHmac("sha256", secret).update(signedPayload).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(h1, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Subscription sync helpers (service-role writes only)
// ---------------------------------------------------------------------------

export function planFromPriceId(priceId: string | undefined | null): PlanKey | null {
  if (!priceId) return null;
  return PRICE_TO_PLAN[priceId] ?? null;
}

export function planFromSubscriptionItems(items: any[] | undefined | null): PlanKey | null {
  if (!items?.length) return null;
  for (const item of items) {
    const plan = planFromPriceId(item?.price?.id);
    if (plan) return plan;
  }
  return null;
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

export async function upsertSubscription(
  userId: string,
  fields: {
    plan: string;
    status: string;
    providerCustomerId?: string | null;
    providerSubscriptionId?: string | null;
    currentPeriodEnd?: string | null;
    cancelAtPeriodEnd?: boolean;
  }
) {
  const supabase = getServiceClient();
  const payload: Record<string, any> = {
    user_id: userId,
    plan: fields.plan,
    status: fields.status,
    provider: PADDLE_PROVIDER,
    updated_at: new Date().toISOString(),
  };
  if (fields.providerCustomerId !== undefined)
    payload.provider_customer_id = fields.providerCustomerId;
  if (fields.providerSubscriptionId !== undefined)
    payload.provider_subscription_id = fields.providerSubscriptionId;
  if (fields.currentPeriodEnd !== undefined)
    payload.current_period_end = fields.currentPeriodEnd;
  if (fields.cancelAtPeriodEnd !== undefined)
    payload.cancel_at_period_end = fields.cancelAtPeriodEnd;

  const { error } = await supabase
    .from("subscriptions")
    .upsert(payload, { onConflict: "user_id" });
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
}

export async function recordBillingEvent(row: {
  userId: string;
  providerInvoiceId: string;
  amountCents: number | null;
  currency: string | null;
  status: string | null;
  description: string | null;
  invoiceUrl: string | null;
  issuedAt: string | null;
}) {
  const supabase = getServiceClient();
  const { error } = await supabase.from("billing_history").upsert(
    {
      user_id: row.userId,
      provider: PADDLE_PROVIDER,
      provider_invoice_id: row.providerInvoiceId,
      amount_cents: row.amountCents,
      currency: row.currency,
      status: row.status,
      description: row.description,
      invoice_url: row.invoiceUrl,
      issued_at: row.issuedAt,
    },
    { onConflict: "provider,provider_invoice_id" }
  );
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
}

// Idempotency: claim an event_id before processing. Returns false when the
// event was already processed (duplicate delivery) so the caller can skip it.
export async function claimWebhookEvent(
  eventId: string,
  eventType: string,
  subscriptionId: string | null,
  transactionId: string | null
): Promise<boolean> {
  const supabase = getServiceClient();
  const { error } = await supabase.from("paddle_webhook_events").insert({
    event_id: eventId,
    event_type: eventType,
    subscription_id: subscriptionId,
    transaction_id: transactionId,
  });
  if (error) {
    if ((error as any).code === "23505") return false; // unique violation → duplicate
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return true;
}

export async function releaseWebhookEvent(eventId: string) {
  const supabase = getServiceClient();
  await supabase.from("paddle_webhook_events").delete().eq("event_id", eventId);
}
