import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  const [rewardsResult, withdrawalsResult, withdrawalSettingsResult, referralSettingsResult, walletResult, auditResult, casesResult] = await Promise.all([
    db.from("referral_rewards").select("id,payment_reference,referrer_user_id,referred_user_id,amount_kobo,commission_basis_points,recurring_charge,status,created_at").order("created_at", { ascending: false }).limit(100),
    db.from("wallet_withdrawals").select("id,user_id,reference,requested_kobo,fee_kobo,net_kobo,bank_name,account_name,account_last4,status,paystack_transfer_code,created_at,reviewed_at").order("created_at", { ascending: false }).limit(100),
    db.from("wallet_withdrawal_settings").select("withdrawals_enabled,international_withdrawals_enabled,minimum_amount_kobo,fixed_fee_kobo,fee_basis_points").eq("singleton", true).single(),
    db.from("wallet_referral_settings").select("commission_basis_points,recurring_commissions_enabled").eq("singleton", true).single(),
    db.from("wallets").select("withdrawable_balance_kobo"),
    db.from("wallet_financial_audit").select("event_type,subject_user_id,reference,details,created_at").in("event_type", ["referral_dispute_open", "referral_dispute_resolved"]).order("created_at", { ascending: false }).limit(1000),
    db.from("referral_reconciliation_cases").select("id,user_id,payment_reference,reversal_reference,original_liability_kobo,outstanding_kobo,status,created_at").eq("status", "open").order("created_at", { ascending: false }).limit(100),
  ]);
  if ([rewardsResult, withdrawalsResult, withdrawalSettingsResult, referralSettingsResult, walletResult, auditResult, casesResult].some((result) => result.error)) {
    throw createError({ statusCode: 503, statusMessage: "Could not load wallet administration." });
  }
  const withdrawals = withdrawalsResult.data || [];
  const rewards = rewardsResult.data || [];
  const audit = auditResult.data || [];
  const resolvedDisputes = new Set(audit.filter((row: any) => row.event_type === "referral_dispute_resolved").map((row: any) => row.details?.dispute_reference));
  const openDisputes = audit.filter((row: any) => row.event_type === "referral_dispute_open" && !resolvedDisputes.has(row.details?.dispute_reference));
  const outstandingWithdrawals = withdrawals.filter((row: any) => ["requested", "approved", "processing", "pending"].includes(row.status)).reduce((sum: number, row: any) => sum + Number(row.requested_kobo), 0);
  const pendingRewards = rewards.filter((row: any) => row.status === "pending").reduce((sum: number, row: any) => sum + Number(row.amount_kobo), 0);
  const withdrawableLiability = (walletResult.data || []).reduce((sum: number, row: any) => sum + Number(row.withdrawable_balance_kobo), 0);
  return {
    rewards,
    withdrawals,
    openDisputes,
    reconciliationCases: casesResult.data || [],
    settings: { ...withdrawalSettingsResult.data, ...referralSettingsResult.data },
    metrics: { pendingRewardsKobo: pendingRewards, outstandingWithdrawalsKobo: outstandingWithdrawals, withdrawableLiabilityKobo: withdrawableLiability },
  };
});
