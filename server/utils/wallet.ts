import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";
import { paystackFetch } from "./paystack";

export async function applyVerifiedWalletFunding(reference: unknown) {
  if (typeof reference !== "string" || !/^ahbee_wallet_[a-f0-9]{32}$/i.test(reference)) return false;
  const supabase = getServiceClient();
  const { data: ngn, error: ngnError } = await supabase.from("wallet_transactions")
    .select("user_id, amount_kobo, status").eq("reference", reference).eq("kind", "funding").maybeSingle();
  const { data: usd, error: usdError } = await supabase.from("wallet_currency_transactions")
    .select("user_id, currency, amount_minor, status").eq("reference", reference).eq("kind", "funding").maybeSingle();
  if (ngnError || usdError) throw createError({ statusCode: 503, statusMessage: "Could not inspect the wallet payment." });
  const pending = usd || ngn;
  if (!pending || pending.status === "failed") return false;
  const currency = usd ? usd.currency : "NGN";
  const amountMinor = usd ? usd.amount_minor : ngn.amount_kobo;
  const verified = await paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
  const payment = verified?.data;
  if (payment?.status !== "success" || payment.reference !== reference || payment.currency !== currency || payment.amount !== amountMinor || payment.metadata?.purpose !== "wallet_funding" || payment.metadata?.user_id !== pending.user_id || (payment.metadata?.wallet_currency && payment.metadata.wallet_currency !== currency)) return false;
  const { data: applied, error: applyError } = usd
    ? await supabase.rpc("apply_wallet_currency_funding", { p_reference: reference, p_user_id: pending.user_id, p_amount_minor: amountMinor, p_currency: currency })
    : await supabase.rpc("apply_wallet_funding", { p_reference: reference, p_user_id: pending.user_id, p_amount_kobo: amountMinor });
  if (applyError) throw createError({ statusCode: 503, statusMessage: "Could not apply the verified wallet payment." });
  return applied === true;
}

export async function failPendingWalletFunding(reference: string) {
  const supabase = getServiceClient();
  await Promise.all([
    supabase.from("wallet_transactions").update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("kind", "funding").eq("status", "pending"),
    supabase.from("wallet_currency_transactions").update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("kind", "funding").eq("status", "pending"),
  ]);
}
