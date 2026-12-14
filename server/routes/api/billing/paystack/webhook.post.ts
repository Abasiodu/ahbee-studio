import { defineHandler } from "nitro";
import { createError, getRequestHeader, readRawBody } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import {
  claimWebhookEvent,
  findUserIdByPaystackCustomer,
  findUserIdByPaystackSubscription,
  getPaystackConfig,
  paystackFetch,
  recordBillingFromTransaction,
  verifyPaystackSignature,
} from "../../../../utils/paystack";

async function resolveUserId(data: any): Promise<string | null> {
  // Try metadata first (set by us during checkout)
  const metadata = data?.metadata || {};
  if (typeof metadata.user_id === "string" && metadata.user_id) {
    return metadata.user_id;
  }

  // Try by Paystack subscription code
  const bySubscription = await findUserIdByPaystackSubscription(
    data?.subscription?.subscription_code || data?.subscription_code || null
  );
  if (bySubscription) return bySubscription;

  // Try by Paystack customer code
  const byCustomer = await findUserIdByPaystackCustomer(
    data?.customer?.customer_code || null
  );
  if (byCustomer) return byCustomer;

  return null;
}

export default defineHandler(async (event) => {
  const { webhookSecret } = getPaystackConfig();
  if (!webhookSecret) {
    throw createError({
      statusCode: 503,
      statusMessage: "Paystack webhook secret is not configured.",
    });
  }

  const rawBody = await readRawBody(event);
  if (rawBody == null) {
    throw createError({ statusCode: 400, statusMessage: "Missing request body" });
  }
  const bodyText = typeof rawBody === "string" ? rawBody : new TextDecoder().decode(rawBody);

  const signatureHeader = getRequestHeader(event, "x-paystack-signature");
  if (!verifyPaystackSignature(bodyText, signatureHeader, webhookSecret)) {
    throw createError({ statusCode: 401, statusMessage: "Invalid webhook signature" });
  }

  let payload: any;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "Invalid JSON body" });
  }

  const eventId: string = payload?.event || "";
  const eventType: string = payload?.event || "";
  const data: any = payload?.data || {};

  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: "Missing event" });
  }

  const userId = await resolveUserId(data);

  const claimed = await claimWebhookEvent({
    eventId,
    eventType,
    paystackSubscriptionCode: data?.subscription?.subscription_code || null,
    paystackTransactionReference: data?.reference || null,
    paystackCustomerCode: data?.customer?.customer_code || null,
    userId,
  });
  if (!claimed) {
    return { received: true, duplicate: true };
  }

  try {
    if (eventType === "charge.success") {
      if (userId) {
        await recordBillingFromTransaction({ userId, transaction: data });
      }
    } else if (eventType === "subscription.not_renewed") {
      if (userId) {
        const supabase = getServiceClient();
        await supabase
          .from("subscriptions")
          .update({
            status: "canceled",
            cancel_at_period_end: true,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId);
      }
    } else if (eventType === "invoice.payment_failed") {
      if (userId) {
        await recordBillingFromTransaction({ userId, transaction: data });
      }
    }
    // All other event types are acknowledged and ignored
  } catch (err: any) {
    // Remove the claim so Paystack's retry can reprocess this event
    const supabase = getServiceClient();
    await supabase.from("paystack_webhook_events").delete().eq("event_id", eventId);
    throw err;
  }

  return { received: true };
});
