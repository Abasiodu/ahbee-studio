import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { resolveNigerianAccount } from "../../../../utils/paystack-banks";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../../utils/wallet-currency";
import { consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const country = await getRegisteredWalletCountry(userId, db);
  if (!country) throw createError({ statusCode: 409, statusMessage: "Confirm your registered country before verifying a bank account." });
  if (!isWalletPayoutCountry(country)) throw createError({ statusCode: 403, statusMessage: "Bank verification is available only for Nigerian payout accounts." });
  const body = await readBody<{ pin?: string; accountNumber?: string; bankCode?: string }>(event);
  if (!/^\d{10}$/.test(body?.accountNumber || "") || typeof body?.bankCode !== "string" || !/^[a-zA-Z0-9_-]{2,24}$/.test(body.bankCode)) {
    throw createError({ statusCode: 400, statusMessage: "Enter a valid 10-digit account number and select a supported bank." });
  }
  await consumeWalletRateLimit(userId, "recipient", db);
  await verifyWalletPin(userId, body.pin, db);
  const { bank, accountName } = await resolveNigerianAccount(body.accountNumber, body.bankCode);
  return { bank, accountName };
});
