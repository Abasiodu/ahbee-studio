import { defineHandler } from "nitro";
import { createError, getRequestHeader, readRawBody } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import {
  PLANS,
  buildWebhookEventId,
  claimWebhookEvent,
  findUserIdByPaystackCustomer,
  findUserIdByPaystackSubscription,
  getKnownPlanCodes,
  getSubscriptionRow,
  planKeyFromAmountKobo,
  planKeyFromPlanCode,
  recordBillingFromTransaction,
  upsertSubscriptionFromPaystack,
  verifyPaystackSignature,
  type PlanKey,
} from "../../../../utils/paystack";

function addOneMonth(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return addOneMonth(null);
  d.setMonth(d.getMonth() + 1);
  return d.toISOString();
}

async function resolveUserId(data: any): Promise<string | null> {
  const metadata = data?.metadata || {};
  if (typeof metadata.user_id === "string" && metadata.user_id) {
    return metadata.user_id;
  }
  const bySubscription = await findUserIdByPaystackSubscription(
    data?.subscription?.subscription_code || data?.subscription_code || null
  );
  if (bySubscription) return bySubscription;
  const byCustomer = await findUserIdByPaystackCustomer(
    data?.customer?.customer_code || data?.customer_code || null
  );
  if (byCustomer) return byCustomer;
  return null;
}

async function resolvePlanKey(
  data: any,
  known: Record<string, PlanKey>
): Promise<PlanKey | null> {
  const metaPlan = data?.metadata?.plan;
  if (metaPlan === "growth" || metaPlan === "business_pro") return metaPlan;
  const code =
    data?.plan?.plan_code ||
    data?.subscription?.plan?.plan_code ||
    data?.plan_code ||
    null;
  const byCode = planKeyFromPlanCode(code, known);
  if (byCode) return byCode;
  const amount =
    typeof data?.amount === "number" ? data.amount : data?.plan?.amount;
  return planKeyFromAmountKobo(amount);
}

export default defineHandler(async (event) => {
  // 1) Read the RAW body first — signature verification needs it untouched.
  const rawBody = await readRawBody(event);
  if (rawBody == null) {
    throw createError({ statusCode: 400, statusMessage: "Missing request body" });
  }
  const bodyText =
    typeof rawBody === "string" ? rawBody : new TextDecoder().decode(rawBody);

  // 2) Verify the signature (HMAC-SHA512 of raw body with the secret key).
  const signatureHeader = getRequestHeader(event, "x-paystack-signature");
  if (!verifyPaystackSignature(bodyText, signatureHeader)) {
    throw createError({ statusCode: 401, statusMessage: "Invalid webhook signature" });
  }

  let payload: any;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "Invalid JSON body" });
  }

  const eventType: string = payload?.event || "";
  const data: any = payload?.data || {};
  if (!eventType) {
    throw createError({ statusCode: 400, statusMessage: "Missing event" });
  }

  // 3) Claim this event once — duplicates are acknowledged and ignored.
  const eventId = buildWebhookEventId(eventType, data);
  const userId = await resolveUserId(data);
  const claimed = await claimWebhookEvent({
    eventId,
    eventType,
    paystackSubscriptionCode:
      data?.subscription?.subscription_code || data?.subscription_code || null,
    paystackTransactionReference: data?.reference || null,
    paystackCustomerCode: data?.customer?.customer_code || data?.customer_code || null,
    userId,
  });
  if (!claimed) {
    return { received: true, duplicate: true };
  }

  try {
    const known = await getKnownPlanCodes();
    const supabase = getServiceClient();

    if (eventType === "charge.success" || eventType === "invoice.paid") {
      if (userId) {
        await recordBillingFromTransaction({ userId, transaction: data });
        const planKey = await resolvePlanKey(data, known);
        const amountOk =
          !planKey || data.amount == null || data.amount === PLANS[planKey].amountKobo;
        const currencyOk = !data.currency || data.currency === "NGN";
        if (planKey && amountOk && currencyOk) {
          const start = data.paid_at || data.created_at || new Date().toISOString();
          await upsertSubscriptionFromPaystack({
            userId,
            planKey,
            paystackCustomerCode: data.customer?.customer_code || null,
            paystackSubscriptionCode:
              data.subscription?.subscription_code || data.subscription_code || null,
            paystackPlanCode:
              data.plan?.plan_code || data.subscription?.plan?.plan_code || null,
            status: "active",
            currentPeriodStart: start,
            // Always paid_at + 1 month (never "old end + 1 month"), so a
            // duplicate-style second event can never double-extend access.
            currentPeriodEnd: addOneMonth(start),
            cancelAtPeriodEnd: false,
          });
        }
      }
    } else if (eventType === "subscription.create") {
      if (userId) {
        const planKey = await resolvePlanKey(data, known);
        if (planKey) {
          const start = data.created_at || new Date().toISOString();
          await upsertSubscriptionFromPaystack({
            userId,
            planKey,
            paystackCustomerCode: data.customer?.customer_code || null,
            paystackSubscriptionCode: data.subscription_code || null,
            paystackPlanCode: data.plan?.plan_code || null,
            status: data.status || "active",
            currentPeriodStart: start,
            currentPeriodEnd: data.next_payment_date || addOneMonth(start),
            cancelAtPeriodEnd: false,
          });
        }
      }
    } else if (eventType === "invoice.payment_failed") {
      if (userId) {
        await recordBillingFromTransaction({ userId, transaction: data });
        // Grace period: access continues until the paid period ends.
        await supabase
          .from("subscriptions")
          .update({
            status: "past_due",
            paystack_status: "past_due",
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId);
      }
    } else if (eventType === "subscription.not_renewed") {
      if (userId) {
        const row = await getSubscriptionRow(userId);
        const ended = row?.current_period_end
          ? new Date(row.current_period_end).getTime() <= Date.now()
          : true;
        await supabase
          .from("subscriptions")
          .update({
            status: ended ? "canceled" : "past_due",
            paystack_status: ended ? "canceled" : "past_due",
            cancel_at_period_end: true,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId);
      }
    } else if (eventType === "subscription.disable") {
      if (userId) {
        await supabase
          .from("subscriptions")
          .update({
            status: "canceled",
            paystack_status: "disabled",
            cancel_at_period_end: true,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId);
      }
    }
    // All other event types are acknowledged and ignored.
  } catch (err: any) {
    // Remove the claim so Paystack's automatic retry can reprocess this event.
    const supabase = getServiceClient();
    await supabase.from("paystack_webhook_events").delete().eq("event_id", eventId);
    throw err;
  }

  return { received: true };
});
