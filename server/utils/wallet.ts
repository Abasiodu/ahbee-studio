import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";
import { getPaystackConfig, paystackFetch } from "./paystack";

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
  const mismatch = payment?.status !== "success" ? `Paystack transaction status is ${String(payment?.status ?? "missing")}, not success.`
    : payment.reference !== reference ? "Paystack returned a different reference."
    : payment.currency !== currency ? `Paystack currency is ${String(payment.currency ?? "missing")}; expected ${currency}.`
    : Number(payment.amount) !== amountMinor ? `Paystack amount is ${String(payment.amount ?? "missing")} minor units; expected ${amountMinor}.`
    : payment.metadata?.purpose !== "wallet_funding" ? `Paystack metadata purpose is ${String(payment.metadata?.purpose ?? "missing")}; expected wallet_funding.`
    : payment.metadata?.user_id !== pending.user_id ? "Paystack metadata user does not match the pending deposit owner."
    : payment.metadata?.wallet_currency !== currency ? `Paystack metadata wallet currency is ${String(payment.metadata?.wallet_currency ?? "missing")}; expected ${currency}.`
    : null;
  if (mismatch) {
    const { keyMode } = getPaystackConfig();
    throw createError({ statusCode: 409, statusMessage: `${mismatch} Paystack key mode: ${keyMode}. Response reference=${String(payment?.reference ?? "missing")}, amount=${String(payment?.amount ?? "missing")}, currency=${String(payment?.currency ?? "missing")}.` });
  }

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