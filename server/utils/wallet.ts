import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";
import { paystackFetch } from "./paystack";

export async function applyVerifiedWalletFunding(reference: unknown, expectedUserId?: string) {
  if (typeof reference !== "string" || !/^ahbee_wallet_[a-f0-9]{32}$/i.test(reference)) return false;
  const supabase = getServiceClient();
  const ngnResult = await supabase.from("wallet_transactions")
    .select("user_id,amount_kobo,status").eq("reference", reference).eq("kind", "funding").maybeSingle();
  if (ngnResult.error) throw createError({ statusCode: 503, statusMessage: "Could not inspect the wallet payment." });

  let pending: any = ngnResult.data;
  let currency = "NGN";
  let amountMinor = Number(pending?.amount_kobo);
  if (!pending) {
    const usdResult = await supabase.from("wallet_currency_transactions")
      .select("user_id,currency,amount_minor,status").eq("reference", reference).eq("kind", "funding").maybeSingle();
    if (usdResult.error) throw createError({ statusCode: 503, statusMessage: "Could not inspect the wallet payment." });
    pending = usdResult.data;
    currency = pending?.currency;
    amountMinor = Number(pending?.amount_minor);
  }
  if (!pending || pending.status === "failed" || (expectedUserId && pending.user_id !== expectedUserId)) return false;
  const verified = await paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
  const payment = verified?.data;
  if (payment?.status !== "success" || payment.reference !== reference || payment.currency !== currency || Number(payment.amount) !== amountMinor || payment.metadata?.purpose !== "wallet_funding" || payment.metadata?.user_id !== pending.user_id || payment.metadata?.wallet_currency !== currency) return false;

  const { data: applied, error: applyError } = currency === "USD"
    ? await supabase.rpc("apply_wallet_currency_funding", { p_reference: reference, p_user_id: pending.user_id, p_amount_minor: amountMinor, p_currency: currency })
    : await supabase.rpc("apply_wallet_funding", { p_reference: reference, p_user_id: pending.user_id, p_amount_kobo: amountMinor });
  if (applyError) throw createError({ statusCode: 503, statusMessage: "Could not apply the verified wallet payment." });
  return applied === true;
}

export async function failPendingWalletFunding(reference: string) {
  const supabase = getServiceClient();
  const [ngn, usd] = await Promise.all([
    supabase.from("wallet_transactions").update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("kind", "funding").eq("status", "pending"),
    supabase.from("wallet_currency_transactions").update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("kind", "funding").eq("status", "pending"),
  ]);
  if (ngn.error && usd.error) throw createError({ statusCode: 503, statusMessage: "Could not update pending wallet funding." });
}

export async function getWalletFundingByReference(reference: string, userId: string) {
  const db = getServiceClient();
  const ngn = await db.from("wallet_transactions").select("user_id").eq("reference", reference).eq("kind", "funding").maybeSingle();
  if (ngn.error) throw createError({ statusCode: 503, statusMessage: "Could not inspect the wallet payment." });
  if (ngn.data) return ngn.data.user_id === userId ? "NGN" : null;
  const usd = await db.from("wallet_currency_transactions").select("user_id,currency").eq("reference", reference).eq("kind", "funding").maybeSingle();
  if (usd.error) throw createError({ statusCode: 503, statusMessage: "Could not inspect the wallet payment." });
  return usd.data?.user_id === userId ? usd.data.currency : null;
}

export async function reconcilePendingWalletFunding(limit = 25) {
  const db = getServiceClient();
  const ngn = await db.from("wallet_transactions").select("reference").eq("kind", "funding").eq("status", "pending").limit(limit);
  if (ngn.error) throw createError({ statusCode: 503, statusMessage: "Could not inspect pending NGN payments." });
  let usdRows: Array<{ reference: string }> = [];
  const usd = await db.from("wallet_currency_transactions").select("reference").eq("kind", "funding").eq("status", "pending").limit(limit);
  if (!usd.error) usdRows = usd.data || [];
  const results = await Promise.all([...(ngn.data || []), ...usdRows].map(({ reference }) => applyVerifiedWalletFunding(reference)));
  return { checked: results.length, credited: results.filter(Boolean).length };
}