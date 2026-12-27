import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const [walletResult, transactionResult, billingResult, rewardResult, attributionResult, planResult, codeResult, settingResult] = await Promise.all([
    db.from("wallets").select("balance_kobo,withdrawable_balance_kobo,currency,updated_at").eq("user_id", userId).maybeSingle(),
    db.from("wallet_transactions").select("kind,amount_kobo,status").eq("user_id", userId),
    db.from("billing_history").select("amount_cents").eq("user_id", userId).eq("provider", "paystack").eq("status", "success").eq("currency", "NGN"),
    db.from("referral_rewards").select("amount_kobo,available_kobo,transferred_kobo,reversed_kobo,debt_recovery_kobo,status").eq("referrer_user_id", userId),
    db.from("referral_attributions").select("referred_user_id").eq("referrer_user_id", userId),
    db.from("subscriptions").select("plan,status,provider,current_period_end").eq("user_id", userId).maybeSingle(),
    db.from("referral_codes").select("code,active").eq("owner_id", userId).eq("active", true).limit(1),
    db.from("wallet_withdrawal_settings").select("withdrawals_enabled,minimum_amount_kobo,fixed_fee_kobo,fee_basis_points").eq("singleton", true).single(),
  ]);
  for (const result of [walletResult, transactionResult, billingResult, rewardResult, attributionResult, planResult, codeResult, settingResult]) {
    if (result.error) throw createError({ statusCode: 503, statusMessage: "Could not load wallet details." });
  }

  const referredIds = (attributionResult.data || []).map((row: any) => row.referred_user_id);
  let successfulReferralCount = 0;
  if (referredIds.length) {
    const { data, error } = await db.from("billing_history").select("user_id").in("user_id", referredIds).eq("provider", "paystack").eq("status", "success").eq("currency", "NGN");
    if (error) throw createError({ statusCode: 503, statusMessage: "Could not load referral activity." });
    successfulReferralCount = new Set((data || []).map((row: any) => row.user_id)).size;
  }
  const referralTotals = (rewardResult.data || []).reduce((totals: any, reward: any) => {
    const net = Math.max(0, Number(reward.amount_kobo) - Number(reward.reversed_kobo) - Number(reward.debt_recovery_kobo));
    if (reward.status !== "rejected") totals.earned += net;
    totals.available += Number(reward.available_kobo);
    totals.transferred += Number(reward.transferred_kobo);
    if (reward.status === "pending") totals.pending += net;
    return totals;
  }, { earned: 0, available: 0, transferred: 0, pending: 0 });
  const walletSubscriptionSpend = (transactionResult.data || []).filter((tx: any) => tx.kind === "subscription" && tx.status === "success").reduce((sum: number, tx: any) => sum + Number(tx.amount_kobo), 0);
  const paystackSubscriptionSpend = (billingResult.data || []).reduce((sum: number, row: any) => sum + Number(row.amount_cents || 0) * 100, 0);

  return {
    wallet: walletResult.data || { balance_kobo: 0, withdrawable_balance_kobo: 0, currency: "NGN" },
    referral: { code: codeResult.data?.[0]?.code || null, registrations: referredIds.length, successful: successfulReferralCount, ...referralTotals },
    subscription: planResult.data || null,
    subscriptionSpendKobo: walletSubscriptionSpend + paystackSubscriptionSpend,
    withdrawal: settingResult.data,
  };
});
