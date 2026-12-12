import { defineHandler } from "nitro";
import { createError, getRequestHeader, readRawBody } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import {
  claimWebhookEvent,
  findUserIdByPaddleCustomer,
  findUserIdByPaddleSubscription,
  getPaddleConfig,
  paddleFetch,
  recordBillingFromTransaction,
  upsertSubscriptionFromPaddle,
  verifyPaddleSignature,
} from "../../../../utils/paddle";

async function resolveUserIdForSubscription(subscription: any): Promise<string | null> {
  const fromCustomData = subscription?.custom_data?.user_id;
  if (typeof fromCustomData === "string" && fromCustomData) return fromCustomData;

  const bySubscription = await findUserIdByPaddleSubscription(subscription?.id);
  if (bySubscription) return bySubscription;

  const byCustomer = await findUserIdByPaddleCustomer(subscription?.customer_id);
  if (byCustomer) return byCustomer;

  return null;
}

async function resolveUserIdForTransaction(transaction: any): Promise<string | null> {
  const fromCustomData = transaction?.custom_data?.user_id;
  if (typeof fromCustomData === "string" && fromCustomData) return fromCustomData;

  const bySubscription = await findUserIdByPaddleSubscription(transaction?.subscription_id);
  if (bySubscription) return bySubscription;

  const byCustomer = await findUserIdByPaddleCustomer(transaction?.customer_id);
  if (byCustomer) return byCustomer;

  return null;
}

async function syncSubscription(subscriptionId: string, userIdHint?: string | null) {
  const subscription = await paddleFetch(`/subscriptions/${subscriptionId}`);
  const userId = userIdHint || (await resolveUserIdForSubscription(subscription));
  if (!userId) return null;
  return upsertSubscriptionFromPaddle({ userId, paddleSubscription: subscription });
}

export default defineHandler(async (event) => {
  const { webhookSecret } = getPaddleConfig();
  if (!webhookSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Paddle webhook secret is not configured. Set PADDLE_WEBHOOK_SECRET environment variable.",
    });
  }

  const rawBody = await readRawBody(event);
  if (rawBody == null) {
    throw createError({ statusCode: 400, statusMessage: "Missing request body" });
  }
  const bodyText = typeof rawBody === "string" ? rawBody : new TextDecoder().decode(rawBody);

  const signatureHeader = getRequestHeader(event, "paddle-signature");
  if (!verifyPaddleSignature(bodyText, signatureHeader, webhookSecret)) {
    throw createError({ statusCode: 401, statusMessage: "Invalid webhook signature" });
  }

  let payload: any;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "Invalid JSON body" });
  }

  const eventId: string = payload?.event_id || "";
  const eventType: string = payload?.event_type || "";
  const data: any = payload?.data || {};

  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: "Missing event_id" });
  }

  const paddleSubscriptionId: string | null =
    data?.id && eventType.startsWith("subscription.") ? data.id : data?.subscription_id || null;
  const paddleTransactionId: string | null =
    data?.id && eventType.startsWith("transaction.") ? data.id : null;
  const paddleCustomerId: string | null = data?.customer_id || null;

  // Resolve the owning user up-front so the idempotency record is linked too.
  let userId: string | null = null;
  if (eventType.startsWith("subscription.")) {
    userId = await resolveUserIdForSubscription(data);
  } else if (eventType.startsWith("transaction.")) {
    userId = await resolveUserIdForTransaction(data);
  }

  const claimed = await claimWebhookEvent({
    eventId,
    eventType,
    paddleSubscriptionId,
    paddleTransactionId,
    paddleCustomerId,
    userId,
  });
  if (!claimed) {
    return { received: true, duplicate: true };
  }

  try {
    if (eventType.startsWith("subscription.")) {
      const subscriptionId = data?.id;
      if (subscriptionId) {
        await syncSubscription(subscriptionId, userId);
      }
    } else if (eventType === "transaction.completed") {
      if (userId) {
        await recordBillingFromTransaction({ userId, transaction: data });
      }
      const subscriptionId = data?.subscription_id;
      if (subscriptionId) {
        await syncSubscription(subscriptionId, userId);
      }
    } else if (eventType === "transaction.payment_failed") {
      // Record the failed payment in billing history, then sync the
      // subscription (Paddle marks it past_due while retrying).
      if (userId) {
        await recordBillingFromTransaction({ userId, transaction: data });
      }
      const subscriptionId = data?.subscription_id;
      if (subscriptionId) {
        await syncSubscription(subscriptionId, userId);
      }
    }
    // All other event types are acknowledged and ignored.
  } catch (err: any) {
    // Remove the claim so Paddle's retry can reprocess this event.
    const supabase = getServiceClient();
    await supabase.from("paddle_webhook_events").delete().eq("event_id", eventId);
    throw err;
  }

  return { received: true };
});
