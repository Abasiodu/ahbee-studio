import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  const [rewardsResult, withdrawalsResult, withdrawalSettingsResult, referralSettingsResult, walletResult, auditResult, casesResult] = await Promise.all([
    db.from("referral_rewards").select("id,payment_reference,referrer_user_id,referred_user_id,amount_kobo,commission_basis_points,recurring_charge,status,created_at").order("created_at", { ascending: false }).limit(100),
    db.from("wallet_withdrawals").select("id,user_id,reference,requested_kobo,fee_kobo,net_kobo,bank_name,account_name,account_last4,status,transfer_reference,rejection_reason,paid_at,created_at,reviewed_at").order("created_at", { ascending: false }).limit(100),
    db.from("wallet_withdrawal_settings").select("withdrawals_enabled,international_withdrawals_enabled,minimum_amount_kobo,fixed_fee_kobo,fee_basis_points").eq("singleton", true).single(),
    db.from("wallet_referral_settings").select("commission_basis_points,recurring_commissions_enabled").eq("singleton", true).single(),
    db.from("wallets").select("user_id,withdrawable_balance_kobo"),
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
  const ids = [...new Set(withdrawals.map((row: any) => row.user_id))];
  const [profilesResult, allRewardsResult] = ids.length ? await Promise.all([
    db.from("profiles").select("id,full_name,first_name,last_name,email").in("id", ids),
    db.from("referral_rewards").select("referrer_user_id,available_kobo").eq("status", "approved"),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  if (profilesResult.error || allRewardsResult.error) throw createError({ statusCode: 503, statusMessage: "Could not load affiliate payout identities." });
  const profileById = new Map((profilesResult.data || []).map((row: any) => [row.id, row]));
  const availableById = new Map<string, number>();
  for (const row of walletResult.data || []) availableById.set(row.user_id, Number(row.withdrawable_balance_kobo || 0));
  for (const row of allRewardsResult.data || []) availableById.set(row.referrer_user_id, (availableById.get(row.referrer_user_id) || 0) + Number(row.available_kobo || 0));
  const withdrawalRows = withdrawals.map((row: any) => {
    const profile: any = profileById.get(row.user_id);
    return {
      ...row,
      affiliate_name: profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || profile?.email || row.account_name || "Affiliate",
      available_earnings_kobo: availableById.get(row.user_id) || 0,
    };
  });
  const outstandingWithdrawals = withdrawals.filter((row: any) => ["requested", "approved", "processing", "pending"].includes(row.status)).reduce((sum: number, row: any) => sum + Number(row.requested_kobo), 0);
  const pendingRewards = rewards.filter((row: any) => row.status === "pending").reduce((sum: number, row: any) => sum + Number(row.amount_kobo), 0);
  const withdrawableLiability = (walletResult.data || []).reduce((sum: number, row: any) => sum + Number(row.withdrawable_balance_kobo), 0) + (allRewardsResult.data || []).reduce((sum: number, row: any) => sum + Number(row.available_kobo), 0);
  return {
    rewards,
    withdrawals: withdrawalRows,
    openDisputes,
    reconciliationCases: casesResult.data || [],
    settings: { ...withdrawalSettingsResult.data, ...referralSettingsResult.data },
    metrics: { pendingRewardsKobo: pendingRewards, outstandingWithdrawalsKobo: outstandingWithdrawals, withdrawableLiabilityKobo: withdrawableLiability },
  };
});
