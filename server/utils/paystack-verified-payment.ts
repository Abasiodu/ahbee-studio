import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";
import { PLANS, buildWebhookEventId, claimWebhookEvent, getKnownPlanCodes, getSubscriptionRow, paystackFetch, planKeyFromPlanCode, recordBillingFromTransaction, upsertSubscriptionFromPaystack } from "./paystack";

export async function findConfirmedPaystackUser(email: unknown) {
  if (typeof email !== "string" || !email || email.length > 320) return null;
  const { data, error } = await getServiceClient().rpc("resolve_paystack_customer_email", { customer_email: email.trim() });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not match the payment customer" });
  return typeof data === "string" ? data : null;
}

export function verifiedPaystackPlanCode(data: any): string | null {
  const code = data?.plan_object?.plan_code || data?.plan?.plan_code || data?.subscription?.plan?.plan_code;
  return typeof code === "string" && /^PLN_[a-z0-9]+$/i.test(code) ? code : null;
}

export async function applyVerifiedPaystackPayment(reference: unknown, expectedUserId?: string) {
  if (typeof reference !== "string" || !/^[a-z0-9._=-]{1,150}$/i.test(reference)) return null;
  const { data } = await paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (data?.status !== "success" || data.reference !== reference || data.currency !== "NGN") return null;
  const paidAt = new Date(data.paid_at);
  if (!data.paid_at || !Number.isFinite(paidAt.getTime())) return null;

  const planCode = verifiedPaystackPlanCode(data);
  const metadataPlan = data?.metadata?.plan;
  const codePlan = planKeyFromPlanCode(planCode, await getKnownPlanCodes());
  const plan = metadataPlan === "growth" || metadataPlan === "business_pro" ? metadataPlan : codePlan;
  if (!plan || (codePlan && codePlan !== plan) || (metadataPlan && metadataPlan !== plan)) return null;
  if (data.amount !== PLANS[plan].amountKobo) return null;
  const userId = await findConfirmedPaystackUser(data.customer?.email);
  if (!userId || (expectedUserId && (userId !== expectedUserId || data.metadata?.user_id !== expectedUserId)) || (data.metadata?.user_id && data.metadata.user_id !== userId)) return null;

  const eventId = buildWebhookEventId("charge.success", data);
  const customer = data.customer?.customer_code || null;
  const subscription = data.subscription?.subscription_code || null;
  const claimed = await claimWebhookEvent({ eventId, eventType: "charge.success", paystackTransactionReference: reference, paystackCustomerCode: customer, paystackSubscriptionCode: subscription, userId });
  if (!claimed) return plan;

  try {
    const previous = await getSubscriptionRow(userId);
    await recordBillingFromTransaction({ userId, transaction: data });
    const referralFunction = data.currency === "USD" ? "wallet_record_currency_referral_payment" : "wallet_record_referral_payment";
    const { error: referralError } = await getServiceClient().rpc(referralFunction, { p_reference: reference });
    if (referralError) throw referralError;
    if (!previous?.current_period_start || paidAt.getTime() >= new Date(previous.current_period_start).getTime()) {
      const samePlan = previous?.plan === plan;
      const priorEnd = previous?.current_period_end ? new Date(previous.current_period_end) : null;
      const periodStart = samePlan && priorEnd && priorEnd.getTime() > paidAt.getTime() ? priorEnd : paidAt;
      const end = new Date(periodStart);
      const day = end.getUTCDate();
      end.setUTCDate(1);
      end.setUTCMonth(end.getUTCMonth() + 1);
      const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
      end.setUTCDate(Math.min(day, lastDay));
      await upsertSubscriptionFromPaystack({
        userId, planKey: plan, paystackCustomerCode: customer, paystackSubscriptionCode: subscription,
        paystackPlanCode: planCode, status: "active", currentPeriodStart: periodStart.toISOString(), currentPeriodEnd: end.toISOString(),
      });
    }
  } catch (error) {
    await getServiceClient().from("paystack_webhook_events").delete().eq("event_id", eventId);
    throw error;
  }
  return plan;
}
