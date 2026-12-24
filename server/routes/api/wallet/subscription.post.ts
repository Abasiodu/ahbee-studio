import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../utils/gsc";

const amounts = { growth: 750000, business_pro: 1500000 } as const;

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const { plan } = await readBody<{ plan?: string }>(event);
  if (plan !== "growth" && plan !== "business_pro") throw createError({ statusCode: 400, statusMessage: "Select a valid subscription plan." });
  const reference = `ahbee_wallet_sub_${userId}_${crypto.randomUUID().replaceAll("-", "")}`;
  const { data, error } = await getServiceClient().rpc("pay_subscription_with_wallet", {
    p_reference: reference, p_user_id: userId, p_plan: plan, p_amount_kobo: amounts[plan],
  });
  if (error) throw createError({ statusCode: 503, statusMessage: "Wallet payment could not be processed." });
  if (data !== true) throw createError({ statusCode: 402, statusMessage: "Wallet balance is insufficient. Fund your wallet or use Paystack." });
  return { success: true, reference };
});
