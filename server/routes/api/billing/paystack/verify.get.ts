import { defineHandler } from "nitro";
import { createError, getQuery, sendRedirect } from "nitro/h3";
import { getWalletIdentity } from "../../../../utils/wallet-security";
import { applyVerifiedWalletFunding, getWalletFundingByReference } from "../../../../utils/wallet";
import { applyVerifiedPaystackPayment } from "../../../../utils/paystack-verified-payment";

export default defineHandler(async (event) => {
  const reference = getQuery(event).reference;
  if (typeof reference !== "string") throw createError({ statusCode: 400, statusMessage: "Payment reference is required." });
  const { userId } = await getWalletIdentity(event);
  const currency = await getWalletFundingByReference(reference, userId);
  if (currency) {
    await applyVerifiedWalletFunding(reference, userId);
    return sendRedirect(event, `/wallet?tab=activity&wallet=funding&reference=${encodeURIComponent(reference)}`, 302);
  }
  await applyVerifiedPaystackPayment(reference);
  return sendRedirect(event, "/pricing?payment=verified", 302);
});