import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { asKobo, consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const body = await readBody<{ pin?: string; amountNaira?: number; idempotencyKey?: string }>(event);
  await consumeWalletRateLimit(userId, "referral_transfer", db);
  await verifyWalletPin(userId, body?.pin, db);
  const amountKobo = asKobo(body?.amountNaira);
  if (typeof body?.idempotencyKey !== "string" || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid referral transfer request." });
  }
  const { data, error } = await db.rpc("wallet_transfer_referral", {
    p_user: userId,
    p_amount: amountKobo,
    p_reference: `ahbee_referral_${userId}_${body.idempotencyKey}`,
  });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not transfer referral earnings." });
  return { ok: true, amountKobo };
});
