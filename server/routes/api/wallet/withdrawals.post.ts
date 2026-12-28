import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { asKobo, consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin, walletReference } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate) throw createError({ statusCode: 403, statusMessage: "Approved affiliate access required." });
  await requireWalletUnlock(event, userId, db);
  const country = await getRegisteredWalletCountry(userId, db);
  if (!isWalletPayoutCountry(country)) throw createError({ statusCode: 403, statusMessage: "International payouts are not currently available because no supported international payout method is configured." });
  const body = await readBody<{ pin?: string; amountNaira?: number; idempotencyKey?: string }>(event);
  await consumeWalletRateLimit(userId, "withdrawal", db);
  await verifyWalletPin(userId, body?.pin, db);
  const amountKobo = asKobo(body?.amountNaira);
  if (typeof body?.idempotencyKey !== "string" || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal request." });
  }
  const { data: withdrawalId, error } = await db.rpc("wallet_request_manual_withdrawal", {
    p_user: userId, p_amount: amountKobo, p_idempotency: body.idempotencyKey, p_reference: walletReference("ahbee_affwd"),
  });
  if (error || typeof withdrawalId !== "string") throw createError({ statusCode: 409, statusMessage: error?.message || "Could not request this withdrawal." });
  const { data: withdrawal, error: lookupError } = await db.from("wallet_withdrawals")
    .select("id,reference,requested_kobo,status,bank_name,account_name,account_last4,created_at,transfer_reference")
    .eq("id", withdrawalId).eq("user_id", userId).single();
  if (lookupError || !withdrawal) throw createError({ statusCode: 503, statusMessage: "Withdrawal request was recorded but could not be loaded." });
  return { withdrawal };
});
