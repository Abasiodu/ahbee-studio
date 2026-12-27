import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { asKobo, consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin, walletReference } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const country = await getRegisteredWalletCountry(userId, db);
  if (!country) throw createError({ statusCode: 409, statusMessage: "Confirm your registered country before requesting a withdrawal." });
  if (!isWalletPayoutCountry(country)) throw createError({ statusCode: 403, statusMessage: "Paystack withdrawals are currently available only for accounts registered in Nigeria." });
  const body = await readBody<{ pin?: string; amountNaira?: number; recipientId?: string; idempotencyKey?: string }>(event);
  await consumeWalletRateLimit(userId, "withdrawal", db);
  await verifyWalletPin(userId, body?.pin, db);
  const amountKobo = asKobo(body?.amountNaira);
  if (typeof body?.recipientId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.recipientId)) throw createError({ statusCode: 400, statusMessage: "Select a saved payout account." });
  if (typeof body?.idempotencyKey !== "string" || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal request." });
  const { data, error } = await db.rpc("wallet_request_withdrawal", {
    p_user: userId,
    p_recipient: body.recipientId,
    p_amount: amountKobo,
    p_idempotency: body.idempotencyKey,
    p_reference: walletReference("ahbee_wd"),
  });
  if (error || typeof data !== "string") {
    throw createError({ statusCode: 409, statusMessage: error?.message || "Could not request this withdrawal." });
  }
  const { data: withdrawal, error: lookupError } = await db.from("wallet_withdrawals")
    .select("id,reference,requested_kobo,fee_kobo,net_kobo,status,bank_name,account_last4,created_at")
    .eq("id", data).eq("user_id", userId).single();
  if (lookupError || !withdrawal) throw createError({ statusCode: 503, statusMessage: "Withdrawal request was recorded but could not be loaded." });
  return { withdrawal };
});
