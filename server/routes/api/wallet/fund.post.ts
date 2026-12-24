import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { verifyUser, getServiceClient, getAppOrigin } from "../../../utils/gsc";
import { paystackFetch } from "../../../utils/paystack";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const { amountNaira } = await readBody<{ amountNaira?: number }>(event);
  if (!Number.isSafeInteger(amountNaira) || !amountNaira || amountNaira < 100 || amountNaira > 1000000) {
    throw createError({ statusCode: 400, statusMessage: "Enter an amount between ₦100 and ₦1,000,000." });
  }
  const service = getServiceClient();
  const { data: userData, error: userError } = await service.auth.admin.getUserById(userId);
  if (userError || !userData.user?.email) throw createError({ statusCode: 401, statusMessage: "Verified account email required." });
  const reference = `ahbee_wallet_${userId}_${crypto.randomUUID().replaceAll("-", "")}`;
  const amount = amountNaira * 100;
  const { error: insertError } = await service.from("wallet_transactions").insert({
    user_id: userId, reference, kind: "funding", amount_kobo: amount,
    status: "pending", description: "Wallet funding",
  });
  if (insertError) throw createError({ statusCode: 503, statusMessage: "Could not create wallet funding record." });
  try {
    const result = await paystackFetch("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: userData.user.email, amount, currency: "NGN", reference,
        callback_url: `${getAppOrigin(event)}/wallet?funding=${encodeURIComponent(reference)}`,
        metadata: { user_id: userId, kind: "wallet_funding", reference },
      }),
    });
    if (!result?.data?.authorization_url) throw new Error("Paystack did not return a checkout URL.");
    return { authorizationUrl: result.data.authorization_url, reference };
  } catch (error) {
    await service.from("wallet_transactions").update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("user_id", userId);
    throw error;
  }
});
