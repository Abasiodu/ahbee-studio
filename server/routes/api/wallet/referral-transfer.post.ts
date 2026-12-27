import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { asKobo, consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";
import { getRegisteredWalletCountry, walletCurrencyForCountry } from "../../../utils/wallet-currency";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const body = await readBody<{ pin?: string; amount?: number; amountNaira?: number; currency?: string; idempotencyKey?: string }>(event);
  const userCurrency = walletCurrencyForCountry(await getRegisteredWalletCountry(userId, db));
  if (!userCurrency) throw createError({ statusCode: 409, statusMessage: "Confirm your registered country before transferring referral earnings." });
  if (body?.currency !== userCurrency) throw createError({ statusCode: 403, statusMessage: "Transfer currency does not match your registered wallet currency." });
  await consumeWalletRateLimit(userId, "referral_transfer", db);
  await verifyWalletPin(userId, body?.pin, db);
  const amountMinor = asKobo(body?.amount ?? body?.amountNaira);
  if (typeof body?.idempotencyKey !== "string" || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid referral transfer request." });
  }

  if (userCurrency === "USD") {
    const { data, error } = await db.rpc("wallet_transfer_currency_referral", {
      p_user: userId,
      p_currency: userCurrency,
      p_amount_minor: amountMinor,
      p_reference: `ahbee_referral_${userId}_${body.idempotencyKey}`,
    });
    if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not transfer USD referral earnings." });
    return { ok: true, amountMinor, currency: userCurrency };
  }

  const { data, error } = await db.rpc("wallet_transfer_referral", {
    p_user: userId,
    p_amount: amountMinor,
    p_reference: `ahbee_referral_${userId}_${body.idempotencyKey}`,
  });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not transfer referral earnings." });
  return { ok: true, amountMinor, currency: userCurrency };
});
