import { defineHandler } from "nitro";
import { createError, getRequestHeader, readRawBody } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import {
  claimWebhookEvent,
  getPaddleConfig,
  planFromSubscriptionItems,
  recordBillingEvent,
  releaseWebhookEvent,
  upsertSubscription,
  verifyPaddleSignature,
} from "../../../../utils/paddle";

// Paddle Billing webhook endpoint (Sandbox).
// - Verifies the Paddle-Signature HMAC over the RAW request body.
// - Deduplicates events by event_id (paddle_webhook_events).
// - Activates/updates/cancels subscriptions in Supabase using the
//   service-role client. Premium access is granted ONLY here, after a
//   verified Paddle event — never from frontend state.

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.updated",
  "subscription.canceled",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
]);

function resolveUserId(payload: any): string | null {
  const fromCustomData = payload?.data?.custom_data?.user_id;
  if (typeof fromCustomData === "string" && fromCustomData) return fromCustomData;
  return null;
}

async function findUserIdByPaddleSubscription(subscriptionId: string): Promise<string | null> {
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("provider_subscription_id", subscriptionId)
    .maybeSingle();
  return data?.user_id ?? null;
}

async function handleSubscriptionEvent(payload: any) {
  const data = payload?.data || {};
  const subscriptionId: string | undefined = data.id;
  if (!subscriptionId) return;

  const userId =
    resolveUserId(payload) || (await findUserIdByPaddleSubscription(subscriptionId));
  if (!userId) {
    // Cannot link this subscription to a user yet — acknowledge so Paddle
    // does not retry forever; the event is recorded for audit.
    console.warn(
      `[paddle-webhook] No user link for subscription ${subscriptionId} (${payload.event_type})`
    );
    return;
  }

  const plan = planFromSubscriptionItems(data.items);
  const status: string = data.status || "active";
  const currentPeriodEnd: string | null =
    data.current_billing_period?.ends_at || data.next_billed_at || null;
  const cancelAtPeriodEnd = Boolean(data.cancellation?.effective_date);

  await upsertSubscription(userId, {
    // Keep the existing plan when Paddle sends an event without items.
    plan: plan ?? (status === "canceled" ? "free" : "growth"),
    status,
    providerCustomerId: data.customer_id ?? null,
    providerSubscriptionId: subscriptionId,
    currentPeriodEnd,
    cancelAtPeriodEnd,
  });
}

async function handleTransactionEvent(payload: any) {
  const data = payload?.data || {};
  const transactionId: string | undefined = data.id;
  if (!transactionId) return;

  // Only completed payments create billing records / confirm payment.
  if (data.status !== "completed") return;

  const subscriptionId: string | undefined = data.subscription_id;
  let userId = resolveUserId(payload);
  if (!userId && subscriptionId) {
    userId = await findUserIdByPaddleSubscription(subscriptionId);
  }
  if (!userId) {
    console.warn(
      `[paddle-webhook] Completed transaction ${transactionId} has no linked user`
    );
    return;
  }

  const details = data.details || {};
  const lineItems = details.line_items || [];
  const firstItem = lineItems[0] || {};
  const totals = details.totals || {};
  const amountCents =
    typeof totals.total === "string" ? parseInt(totals.total, 10) : null;

  await recordBillingEvent({
    userId,
    providerInvoiceId: transactionId,
    amountCents: Number.isFinite(amountCents) ? amountCents : null,
    currency: totals.currency_code || data.currency_code || "USD",
    status: data.status,
    description: firstItem.product?.name
      ? `${firstItem.product.name} subscription payment`
      : "Subscription payment",
    invoiceUrl: data.invoice_url || null,
    issuedAt: data.created_at || null,
  });
}

export default defineHandler(async (event) => {
  const { webhookSecret } = getPaddleConfig();

  const rawBody = await readRawBody(event, "utf-8");
  if (!rawBody) {
    throw createError({ statusCode: 400, statusMessage: "Empty webhook body" });
  }

  const signature = getRequestHeader(event, "paddle-signature");
  if (!verifyPaddleSignature(rawBody, signature, webhookSecret)) {
    throw createError({ statusCode: 401, statusMessage: "Invalid webhook signature" });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "Invalid JSON payload" });
  }

  const eventId: string | undefined = payload?.event_id;
  const eventType: string = payload?.event_type || "";
  const subscriptionId: string | null = payload?.data?.subscription_id || payload?.data?.id || null;
  const transactionId: string | null =
    payload?.event_type?.startsWith("transaction.") ? payload?.data?.id ?? null : null;

  // Idempotency: skip events we have already processed.
  if (eventId) {
    const claimed = await claimWebhookEvent(eventId, eventType, subscriptionId, transactionId);
    if (!claimed) {
      return { received: true, duplicate: true };
    }
  }

  try {
    if (SUBSCRIPTION_EVENTS.has(eventType)) {
      await handleSubscriptionEvent(payload);
    } else if (eventType === "transaction.completed") {
      await handleTransactionEvent(payload);
    }
    // All other event types are acknowledged and ignored.
  } catch (err) {
    // Release the claim so Paddle's retry can reprocess this event.
    if (eventId) await releaseWebhookEvent(eventId).catch(() => undefined);
    throw err;
  }

  return { received: true };
});
