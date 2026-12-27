import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const query = getQuery(event);
  const { data: transactions, error: transactionError } = await db.from("wallet_transactions")
    .select("id,reference,kind,amount_kobo,status,description,created_at,processed_at")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  const { data: currencyTransactions, error: currencyTransactionError } = await db.from("wallet_currency_transactions")
    .select("id,reference,kind,currency,amount_minor,status,description,created_at,processed_at")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  const { data: bills, error: billError } = await db.from("billing_history")
    .select("id,provider_invoice_id,amount_cents,currency,status,description,issued_at,created_at")
    .eq("user_id", userId).eq("provider", "paystack").order("created_at", { ascending: false }).limit(100);
  const { data: rewards, error: rewardError } = await db.from("referral_rewards")
    .select("id,payment_reference,amount_kobo,available_kobo,transferred_kobo,reversed_kobo,debt_recovery_kobo,status,created_at")
    .eq("referrer_user_id", userId).order("created_at", { ascending: false }).limit(100);
  const { data: currencyRewards, error: currencyRewardError } = await db.from("wallet_currency_referral_rewards")
    .select("id,payment_reference,currency,amount_minor,available_minor,transferred_minor,reversed_minor,status,created_at")
    .eq("referrer_user_id", userId).order("created_at", { ascending: false }).limit(100);
  const { data: withdrawals, error: withdrawalError } = await db.from("wallet_withdrawals")
    .select("reference,fee_kobo,net_kobo,bank_name,account_last4,status")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  if (transactionError || currencyTransactionError || billError || rewardError || currencyRewardError || withdrawalError) {
    throw createError({ statusCode: 503, statusMessage: "Could not load wallet activity." });
  }

  const withdrawalByRef = new Map((withdrawals || []).map((row: any) => [row.reference, row]));
  const rows = [
    ...(transactions || []).map((row: any) => ({
      id: row.id,
      reference: row.reference,
      kind: row.kind,
      currency: "NGN",
      amount_kobo: Number(row.amount_kobo),
      status: row.status,
      description: row.description,
      created_at: row.created_at,
      processed_at: row.processed_at,
      withdrawal: row.kind === "withdrawal" ? withdrawalByRef.get(row.reference) || null : null,
    })),
    ...(currencyTransactions || []).map((row: any) => ({
      id: `currency-${row.id}`,
      reference: row.reference,
      kind: row.kind,
      currency: row.currency,
      amount_kobo: Number(row.amount_minor),
      status: row.status,
      description: row.description,
      created_at: row.created_at,
      processed_at: row.processed_at,
      withdrawal: null,
    })),
    ...(bills || []).map((row: any) => ({
      id: `billing-${row.id}`,
      reference: row.provider_invoice_id,
      kind: "subscription_payment",
      currency: String(row.currency || "NGN").toUpperCase(),
      amount_kobo: Number(row.amount_cents || 0) * (String(row.currency || "NGN").toUpperCase() === "NGN" ? 100 : 1),
      status: row.status,
      description: row.description || "Subscription payment",
      created_at: row.issued_at || row.created_at,
      processed_at: row.issued_at,
      withdrawal: null,
    })),
    ...(rewards || []).map((row: any) => ({
      id: `reward-${row.id}`,
      reference: row.payment_reference,
      kind: "referral_reward",
      currency: "NGN",
      amount_kobo: Math.max(0, Number(row.amount_kobo) - Number(row.reversed_kobo) - Number(row.debt_recovery_kobo)),
      status: row.status,
      description: `Referral commission · ${row.status}`,
      created_at: row.created_at,
      processed_at: null,
      referral: { available_kobo: Number(row.available_kobo), transferred_kobo: Number(row.transferred_kobo), reversed_kobo: Number(row.reversed_kobo) },
      withdrawal: null,
    })),
    ...(currencyRewards || []).map((row: any) => ({
      id: `currency-reward-${row.id}`,
      reference: row.payment_reference,
      kind: "referral_reward",
      currency: row.currency,
      amount_kobo: Math.max(0, Number(row.amount_minor) - Number(row.reversed_minor)),
      status: row.status,
      description: `Referral commission · ${row.status}`,
      created_at: row.created_at,
      processed_at: null,
      referral: { available_kobo: Number(row.available_minor), transferred_kobo: Number(row.transferred_minor), reversed_kobo: Number(row.reversed_minor) },
      withdrawal: null,
    })),
  ];
  rows.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const type = typeof query.type === "string" ? query.type : "all";
  const allowed = new Set(["all", "subscription", "funding", "referrals", "withdrawals"]);
  const filtered = !allowed.has(type) || type === "all" ? rows : rows.filter((row: any) =>
    type === "subscription" ? row.kind === "subscription" || row.kind === "subscription_payment" :
    type === "funding" ? row.kind === "funding" :
    type === "referrals" ? row.kind === "referral_reward" || row.kind === "referral_transfer" :
    row.kind === "withdrawal"
  );
  return { transactions: filtered.slice(0, 100) };
});
