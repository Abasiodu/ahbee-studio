import { defineHandler } from "nitro";
import { createError, getQuery, getRequestURL, sendRedirect } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import {
  PLANS,
  paystackFetch,
  planKeyFromAmountKobo,
  upsertSubscriptionFromPaystack,
  recordBillingFromTransaction,
  claimWebhookEvent,
  type PlanKey,
} from "../../../../utils/paystack";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { reference?: string };
  const reference = query?.reference;
  if (!reference) {
    throw createError({ statusCode: 400, statusMessage: "Missing payment reference" });
  }

  // Verify the transaction with Paystack server-side
  const transaction = await paystackFetch(`/transaction/verify/${reference}`);
  const data = transaction?.data || {};

  if (data.status !== "success") {
    const origin = getRequestURL(event).origin;
    return sendRedirect(event, `${origin}/pricing?payment=failed`, 302);
  }

  const metadata = data.metadata || {};
  const userId = metadata.user_id as string | undefined;
  const planKey = metadata.plan as PlanKey | undefined;

  if (!userId || !planKey || !(planKey in PLANS)) {
    const origin = getRequestURL(event).origin;
    return sendRedirect(event, `${origin}/pricing?payment=failed`, 302);
  }

  // Idempotency: don't process the same reference twice
  const claimed = await claimWebhookEvent({
    eventId: reference,
    eventType: "charge.success",
    paystackTransactionReference: reference,
    userId,
  });
  if (!claimed) {
    const origin = getRequestURL(event).origin;
    return sendRedirect(event, `${origin}/pricing?payment=duplicate`, 302);
  }

  // Record the payment in billing history
  await recordBillingFromTransaction({ userId, transaction: data });

  // Set subscription period: 1 month from now
  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setMonth(periodEnd.getMonth() + 1);

  // Save subscription to our database
  await upsertSubscriptionFromPaystack({
    userId,
    planKey,
    paystackCustomerCode: data.customer?.customer_code || null,
    paystackSubscriptionCode: data.authorization?.authorization_code || null,
    status: "active",
    currentPeriodStart: data.paid_at || now.toISOString(),
    currentPeriodEnd: periodEnd.toISOString(),
    cancelAtPeriodEnd: false,
  });

  const origin = getRequestURL(event).origin;
  return sendRedirect(event, `${origin}/pricing?checkout=success&plan=${planKey}`, 302);
});
