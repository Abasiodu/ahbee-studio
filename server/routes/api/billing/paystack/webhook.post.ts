import { defineHandler } from "nitro";
import { createError, getRequestHeader, readRawBody } from "nitro/h3";
import { getServiceClient } from "../../../../utils/gsc";
import { buildWebhookEventId, claimWebhookEvent, findUserIdByPaystackSubscription, getSubscriptionRow, paystackFetch, recordBillingFromTransaction, verifyPaystackSignature } from "../../../../utils/paystack";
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

  if (type === "charge.dispute.create" || type === "charge.dispute.resolve" || type === "refund.processed") {
    const supabase = getServiceClient();
    const paymentReference = data.transaction_reference || data.transaction?.reference || data.reference;
    if (typeof paymentReference !== "string") return { received: true };
    let { data: reward, error: rewardError } = await supabase.from("referral_rewards")
      .select("amount_kobo,payment_reference").eq("payment_reference", paymentReference).maybeSingle();
    if (rewardError) throw createError({ statusCode: 503, statusMessage: "Could not verify referral payment" });
    if (!reward) {
      const { data: bill, error: billError } = await supabase.from("billing_history").select("user_id")
        .eq("provider", "paystack").eq("provider_invoice_id", paymentReference).maybeSingle();
      if (billError) throw createError({ statusCode: 503, statusMessage: "Could not verify referral payment" });
      if (!bill) throw createError({ statusCode: 503, statusMessage: "Verified payment record is not available yet" });
      const { data: attribution, error: attributionError } = await supabase.from("referral_attributions")
        .select("referred_user_id").eq("referred_user_id", bill.user_id).maybeSingle();
      if (attributionError) throw createError({ statusCode: 503, statusMessage: "Could not verify referral attribution" });
      if (attribution) {
        const { error: rewardError } = await supabase.rpc("wallet_record_referral_payment", { p_reference: paymentReference });
        if (rewardError) throw createError({ statusCode: 503, statusMessage: "Could not reconcile referral reward" });
        const result = await supabase.from("referral_rewards").select("amount_kobo,payment_reference")
          .eq("payment_reference", paymentReference).maybeSingle();
        reward = result.data;
        if (result.error) throw createError({ statusCode: 503, statusMessage: "Could not verify referral reward" });
      }
    }
    if (!reward) return { received: true };

    const eventKey = buildWebhookEventId(type, data);
    const disputeReference = String(data.id || data.dispute?.id || data.dispute_reference || data.reference || "");
    if (type === "charge.dispute.create") {
      if (!disputeReference) return { received: true };
      const { error } = await supabase.rpc("wallet_open_referral_dispute", {
        p_event_key: eventKey,
        p_payment_reference: paymentReference,
        p_dispute_reference: disputeReference,
      });
      if (error) throw createError({ statusCode: 503, statusMessage: "Could not place referral funds on dispute hold" });
      return { received: true };
    }

    if (type === "charge.dispute.resolve") {
      const rawOutcome = String(data.resolution || data.dispute?.resolution || data.outcome || data.status || "").toLowerCase();
      const outcome = ["won", "merchant", "merchant_won", "merchant_wins"].includes(rawOutcome) ? "won" :
        ["lost", "customer", "customer_won", "customer_wins"].includes(rawOutcome) ? "lost" : null;
      if (!outcome) throw createError({ statusCode: 503, statusMessage: "Paystack dispute outcome needs reconciliation" });
      if (!disputeReference) throw createError({ statusCode: 503, statusMessage: "Paystack dispute reference is missing" });
      const { error } = await supabase.rpc("wallet_resolve_referral_dispute", {
        p_event_key: eventKey,
        p_payment_reference: paymentReference,
        p_dispute_reference: disputeReference,
        p_outcome: outcome,
        p_reversal_commission_kobo: outcome === "lost" ? Number(reward.amount_kobo) : 0,
      });
      if (error) throw createError({ statusCode: 503, statusMessage: "Could not resolve referral dispute" });
      return { received: true };
    }

    const refundAmountKobo = Number(data.amount_refunded || data.refund_amount || data.amount || 0);
    if (refundAmountKobo <= 0) throw createError({ statusCode: 503, statusMessage: "Paystack refund amount needs reconciliation" });
    const verifiedCharge = await paystackFetch(`/transaction/verify/${encodeURIComponent(paymentReference)}`);
    if (verifiedCharge.data?.reference !== paymentReference || verifiedCharge.data?.status !== "success" || verifiedCharge.data?.currency !== "NGN") return { received: true };
    const originalAmountKobo = Number(verifiedCharge.data.amount || 0);
    if (originalAmountKobo <= 0) throw createError({ statusCode: 503, statusMessage: "Verified charge amount needs reconciliation" });
    const commissionToReverse = Math.min(Number(reward.amount_kobo), Math.round(Number(reward.amount_kobo) * refundAmountKobo / originalAmountKobo));
    if (commissionToReverse > 0) {
      const { error } = await supabase.rpc("wallet_reverse_referral", {
        p_event_key: eventKey,
        p_payment_reference: paymentReference,
        p_reversal_reference: `refund:${eventKey}`,
        p_amount_kobo: commissionToReverse,
      });
      if (error) throw createError({ statusCode: 503, statusMessage: "Could not reverse the referral commission" });
    }
    return { received: true };
  }

  if (type.startsWith("transfer.")) {
    const statusByType: Record<string, string> = {
      "transfer.pending": "pending",
      "transfer.success": "success",
      "transfer.failed": "failed",
      "transfer.reversed": "reversed",
    };
    const transferStatus = statusByType[type];
    if (!transferStatus || typeof data.reference !== "string") return { received: true };
    const supabase = getServiceClient();
    const { data: withdrawal, error: withdrawalError } = await supabase.from("wallet_withdrawals")
      .select("reference,net_kobo,paystack_recipient_code").eq("reference", data.reference).maybeSingle();
    if (withdrawalError) throw createError({ statusCode: 503, statusMessage: "Could not verify withdrawal event" });
    if (!withdrawal || data.currency !== "NGN" || Number(data.amount) !== Number(withdrawal.net_kobo) || data.recipient?.recipient_code !== withdrawal.paystack_recipient_code) {
      throw createError({ statusCode: 400, statusMessage: "Withdrawal event does not match a verified payout" });
    }
    const occurredAt = new Date(data.updated_at || data.created_at || Date.now());
    if (!Number.isFinite(occurredAt.getTime())) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal event timestamp" });
    const { error } = await supabase.rpc("wallet_apply_transfer_event", {
      p_event_key: buildWebhookEventId(type, data),
      p_reference: data.reference,
      p_status: transferStatus,
      p_occurred_at: occurredAt.toISOString(),
      p_transfer_code: typeof data.transfer_code === "string" ? data.transfer_code : null,
    });
    if (error) throw createError({ statusCode: 503, statusMessage: "Could not apply withdrawal event" });
    return { received: true };
  }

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
