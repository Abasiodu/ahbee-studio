import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../utils/gsc";
import { PLANS, type PlanKey } from "../../../utils/paystack";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{ plan?: string }>(event);
  const plan = body?.plan as PlanKey | undefined;
  if (!plan || !(plan in PLANS)) throw createError({ statusCode: 400, statusMessage: "Choose a valid subscription plan." });

  const reference = `ahbee_wallet_sub_${randomUUID().replaceAll("-", "")}`;
  const { data, error } = await getServiceClient().rpc("pay_subscription_with_wallet", {
    p_reference: reference,
    p_user_id: userId,
    p_plan: plan,
    p_amount_kobo: PLANS[plan].amountKobo,
  });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not process wallet subscription payment." });
  if (data !== true) throw createError({ statusCode: 402, statusMessage: "Your wallet balance is insufficient. Fund your wallet or use another payment method." });
  return { ok: true, reference, plan };
});
