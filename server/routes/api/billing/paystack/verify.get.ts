import { defineHandler } from "nitro";
import { createError, getQuery, getRequestURL, sendRedirect } from "nitro/h3";
import {
  PLANS,
  paystackFetch,
  buildWebhookEventId,
  claimWebhookEvent,
  recordBillingFromTransaction,
  upsertSubscriptionFromPaystack,
  type PlanKey,
} from "../../../../utils/paystack";

export default defineHandler(async (event) => {
  const origin = getRequestURL(event).origin;
  const fail = () => sendRedirect(event, `${origin}/pricing?payment=failed`, 302);

  const query = getQuery(event) as { reference?: string };
  const reference = query?.reference;
  if (!reference) {
    throw createError({ statusCode: 400, statusMessage: "Missing payment reference" });
  }

  // Ask Paystack directly — never trust the browser's word.
  const transaction = await paystackFetch(
    `/transaction/verify/${encodeURIComponent(reference)}`
  );
  const data = transaction?.data || {};
  const metadata = data.metadata || {};
  const userId = metadata.user_id as string | undefined;
  const planKey = metadata.plan as PlanKey | undefined;

  // Full verification: status + user + plan + reference + amount + currency.
  if (data.status !== "success") return fail();
  if (!userId || !planKey || !(planKey in PLANS)) return fail();
  if (data.reference !== reference) return fail();
  if (data.currency !== "NGN") return fail();
  if (data.amount !== PLANS[planKey].amountKobo) return fail();

  // Same claim ID the webhook uses — whichever arrives first wins,
  // the second is recognised as a duplicate and does nothing.
  const claimed = await claimWebhookEvent({
    eventId: buildWebhookEventId("charge.success", data),
    eventType: "charge.success",
    paystackTransactionReference: reference,
    paystackCustomerCode: data.customer?.customer_code || null,
    userId,
  });
  if (!claimed) {
    return sendRedirect(event, `${origin}/pricing?checkout=success&plan=${planKey}`, 302);
  }

  await recordBillingFromTransaction({ userId, transaction: data });

  const start = data.paid_at ? new Date(data.paid_at) : new Date();
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);

  await upsertSubscriptionFromPaystack({
    userId,
    planKey,
    paystackCustomerCode: data.customer?.customer_code || null,
    paystackSubscriptionCode: data.subscription?.subscription_code || null,
    paystackPlanCode: metadata.plan_code || null,
    status: "active",
    currentPeriodStart: start.toISOString(),
    currentPeriodEnd: end.toISOString(),
    cancelAtPeriodEnd: false,
  });

  return sendRedirect(event, `${origin}/pricing?checkout=success&plan=${planKey}`, 302);
});
