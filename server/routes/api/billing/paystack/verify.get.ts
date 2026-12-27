import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { verifyUser } from "../../../../utils/gsc";
import { applyVerifiedPaystackPayment } from "../../../../utils/paystack-verified-payment";

export default defineHandler(async (event) => {
  const reference = getQuery(event).reference;
  if (typeof reference !== "string") throw createError({ statusCode: 400, statusMessage: "Payment reference is required." });
  const userId = await verifyUser(event);
  const plan = await applyVerifiedPaystackPayment(reference, userId);
  if (!plan) throw createError({ statusCode: 402, statusMessage: "Paystack could not verify a successful payment for this subscription." });
  return { ok: true, plan };
});