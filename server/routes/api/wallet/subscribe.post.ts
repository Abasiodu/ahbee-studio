import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";
import { PLANS, type PlanKey } from "../../../utils/paystack";
import { getRegisteredWalletCountry, walletCurrencyForCountry } from "../../../utils/wallet-currency";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  if (walletCurrencyForCountry(await getRegisteredWalletCountry(userId, db)) !== "NGN") {
    throw createError({ statusCode: 409, statusMessage: "USD wallet subscription payments are unavailable until the USD ledger is enabled. Your NGN balance remains unchanged." });
  }
  const body = await readBody<{ plan?: string; pin?: string }>(event);
  if (!body?.plan || !Object.hasOwn(PLANS, body.plan)) throw createError({ statusCode: 400, statusMessage: "Choose a valid subscription plan." });
  const plan = body.plan as PlanKey;
  await requireWalletUnlock(event, userId, db);
  await verifyWalletPin(userId, body?.pin, db);

  const reference = `ahbee_wallet_sub_${randomUUID().replaceAll("-", "")}`;
  const { data, error } = await db.rpc("pay_subscription_with_wallet", {
    p_reference: reference,
    p_user_id: userId,
    p_plan: plan,
    p_amount_kobo: PLANS[plan].amountKobo,
  });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not process wallet subscription payment." });
  if (data !== true) throw createError({ statusCode: 402, statusMessage: "Your wallet balance is insufficient. Fund your wallet or use another payment method." });
  return { ok: true, reference, plan };
});
