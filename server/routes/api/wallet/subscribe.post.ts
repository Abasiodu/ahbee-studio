import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";
import { PLANS, type PlanKey } from "../../../utils/paystack";
import { getRegisteredWalletCountry, walletCurrencyForCountry } from "../../../utils/wallet-currency";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const currency = walletCurrencyForCountry(await getRegisteredWalletCountry(userId, db));
  if (!currency) throw createError({ statusCode: 409, statusMessage: "Confirm your registered country before paying from your wallet." });
  const body = await readBody<{ plan?: string; pin?: string }>(event);
  if (!body?.plan || !Object.hasOwn(PLANS, body.plan)) throw createError({ statusCode: 400, statusMessage: "Choose a valid subscription plan." });
  const plan = body.plan as PlanKey;
  await requireWalletUnlock(event, userId, db);
  await verifyWalletPin(userId, body?.pin, db);

  const reference = `ahbee_wallet_sub_${randomUUID().replaceAll("-", "")}`;
  const result = currency === "USD"
    ? await db.rpc("pay_subscription_with_currency_wallet", {
      p_reference: reference,
      p_user_id: userId,
      p_plan: plan,
      p_amount_minor: plan === "growth" ? 500 : 1000,
      p_currency: "USD",
    })
    : await db.rpc("pay_subscription_with_wallet", {
      p_reference: reference,
      p_user_id: userId,
      p_plan: plan,
      p_amount_kobo: PLANS[plan].amountKobo,
    });
  if (result.error) throw createError({ statusCode: 503, statusMessage: "Could not process wallet subscription payment." });
  if (result.data !== true) throw createError({ statusCode: 402, statusMessage: `Your ${currency} wallet balance is insufficient. Fund your wallet or transfer approved referral earnings first.` });
  return { ok: true, reference, plan, currency };
});
