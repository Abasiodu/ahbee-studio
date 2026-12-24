import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";
import { paystackFetch } from "./paystack";

export async function applyVerifiedWalletFunding(reference: unknown) {
  if (typeof reference !== "string" || !/^ahbee_wallet_[a-f0-9]{32}$/i.test(reference)) return false;
  const supabase = getServiceClient();
  const { data: pending, error } = await supabase.from("wallet_transactions")
    .select("user_id, amount_kobo, status")
    .eq("reference", reference).eq("kind", "funding").maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not inspect the wallet payment." });
  if (!pending || pending.status === "failed") return false;

  const verified = await paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
  const payment = verified?.data;
  if (payment?.status !== "success" || payment.reference !== reference || payment.currency !== "NGN" || payment.amount !== pending.amount_kobo || payment.metadata?.purpose !== "wallet_funding" || payment.metadata?.user_id !== pending.user_id) {
    return false;
  }
  const { data: applied, error: applyError } = await supabase.rpc("apply_wallet_funding", {
    p_reference: reference,
    p_user_id: pending.user_id,
    p_amount_kobo: pending.amount_kobo,
  });
  if (applyError) throw createError({ statusCode: 503, statusMessage: "Could not apply the verified wallet payment." });
  return applied === true;
}
