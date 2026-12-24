import { defineHandler } from "nitro";
import { createError, getRequestHeader, readRawBody } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import { buildWebhookEventId, claimWebhookEvent, findUserIdByPaystackSubscription, getSubscriptionRow, recordBillingFromTransaction, verifyPaystackSignature } from "../../../../utils/paystack";
import { applyVerifiedPaystackPayment, findConfirmedPaystackUser, verifiedPaystackPlanCode } from "../../../../utils/paystack-verified-payment";
import { applyVerifiedWalletFunding } from "../../../../utils/wallet";

export default defineHandler(async (event) => {
  const rawBody = await readRawBody(event);
  if (!rawBody) throw createError({ statusCode: 400, statusMessage: "Missing request body" });
  if (!verifyPaystackSignature(rawBody, getRequestHeader(event, "x-paystack-signature") ?? null)) {
    throw createError({ statusCode: 401, statusMessage: "Invalid webhook signature" });
  }

  let payload;
  try { payload = JSON.parse(rawBody); }
  catch { throw createError({ statusCode: 400, statusMessage: "Invalid JSON body" }); }
  const type = payload?.event;
  const data = payload?.data;
  if (typeof type !== "string" || !data) throw createError({ statusCode: 400, statusMessage: "Missing event" });

  if (type === "charge.success" || type === "invoice.paid") {
    const reference = data.reference || data.transaction?.reference;
    if (await applyVerifiedWalletFunding(reference)) return { received: true };
    await applyVerifiedPaystackPayment(reference);
    return { received: true };
  }
  if (type === "charge.failed" && typeof data.reference === "string") {
    await getServiceClient().from("wallet_transactions")
      .update({ status: "failed", processed_at: new Date().toISOString() })
      .eq("reference", data.reference).eq("kind", "funding").eq("status", "pending");
    return { received: true };
  }

  if (!["subscription.create", "invoice.payment_failed", "subscription.not_renewed", "subscription.disable"].includes(type)) return { received: true };
  const code = data.subscription?.subscription_code || data.subscription_code;
  const customer = data.customer?.customer_code;
  if (!code || !customer) return { received: true };
  const userId = await findUserIdByPaystackSubscription(code) || (type === "subscription.create" ? await findConfirmedPaystackUser(data.customer?.email) : null);
  if (!userId) return { received: true };
  const row = await getSubscriptionRow(userId);
  if (row?.provider !== "paystack" || row.paystack_customer_code !== customer) return { received: true };

  const supabase = getServiceClient();
  if (type === "subscription.create") {
    // A subscription object alone is not proof of payment. Only attach its ID to an already verified period.
    if (verifiedPaystackPlanCode(data) !== row.paystack_plan_code || !row.paystack_plan_code || !row.current_period_start || row.paystack_subscription_code) return { received: true };
    const { error } = await supabase.from("subscriptions").update({ paystack_subscription_code: code, provider_subscription_id: code })
      .eq("user_id", userId).eq("paystack_customer_code", customer).eq("paystack_plan_code", row.paystack_plan_code).is("paystack_subscription_code", null);
    if (error) throw createError({ statusCode: 503, statusMessage: "Could not record the subscription reference" });
    return { received: true };
  }
  if (row.paystack_subscription_code !== code) return { received: true };
  const eventId = buildWebhookEventId(type, data);
  const claimed = await claimWebhookEvent({ eventId, eventType: type, paystackSubscriptionCode: code, paystackCustomerCode: customer, userId });
  if (!claimed) return { received: true, duplicate: true };

  try {
    if (type === "invoice.payment_failed" && data.status !== "success") await recordBillingFromTransaction({ userId, transaction: { ...data, status: "failed" } });
    const ended = !row.current_period_end || new Date(row.current_period_end).getTime() <= Date.now();
    const status = type === "subscription.disable" || (type === "subscription.not_renewed" && ended) ? "canceled" : "past_due";
    const { error } = await supabase.from("subscriptions").update({
      status, paystack_status: type === "subscription.disable" ? "disabled" : status,
      cancel_at_period_end: type !== "invoice.payment_failed" || row.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    }).eq("user_id", userId).eq("paystack_subscription_code", code);
    if (error) throw createError({ statusCode: 503, statusMessage: "Could not update payment status" });
  } catch (error) {
    await supabase.from("paystack_webhook_events").delete().eq("event_id", eventId);
    throw error;
  }
  return { received: true };
});
