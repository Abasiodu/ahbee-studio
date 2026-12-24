import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";
import { paystackFetch } from "./paystack";

export async function markWalletFundingFailed(reference: unknown) {
  if (typeof reference !== "string" || !/^ahbee_wallet_[0-9a-f-]{36}_[a-f0-9]{32}$/i.test(reference)) return false;
  const { error } = await getServiceClient().from("wallet_transactions")
    .update({ status: "failed", processed_at: new Date().toISOString() })
    .eq("reference", reference).eq("kind", "funding").eq("status", "pending");
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not record failed wallet funding." });
  return true;
}

export async function applyVerifiedWalletFunding(reference: unknown) {
  if (typeof reference !== "string" || !/^ahbee_wallet_[0-9a-f-]{36}_[a-f0-9]{32}$/i.test(reference)) return false;
  const { data } = await paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (data?.status !== "success" || data.reference !== reference || data.currency !== "NGN" || data.metadata?.kind !== "wallet_funding") return false;
  const userId = data.metadata?.user_id;
  if (typeof userId !== "string" || data.metadata?.reference !== reference || !Number.isSafeInteger(data.amount) || data.amount <= 0) return false;
  const service = getServiceClient();
  const { data: tx, error } = await service.from("wallet_transactions").select("user_id,amount_kobo,status").eq("reference", reference).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not verify wallet funding record." });
  if (!tx || tx.user_id !== userId || Number(tx.amount_kobo) !== data.amount) return false;
  if (tx.status === "success") return true;
  if (tx.status !== "pending") return false;
  const { data: credited, error: creditError } = await service.rpc("apply_wallet_funding", {
    p_reference: reference, p_user_id: userId, p_amount_kobo: data.amount,
  });
  if (creditError || credited !== true) throw createError({ statusCode: 503, statusMessage: "Could not apply verified wallet funding." });
  return true;
}
