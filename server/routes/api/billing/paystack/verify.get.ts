import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import { applyVerifiedPaystackPayment } from "../../../../utils/paystack-verified-payment";

export default defineHandler(async (event) => {
  let plan;
  try {
    plan = await applyVerifiedPaystackPayment(getQuery(event).reference);
  } catch {
    return sendRedirect(event, "/pricing?checkout=failed", 302);
  }
  return sendRedirect(event, plan ? `/pricing?checkout=success&plan=${plan}` : "/pricing?checkout=failed", 302);
});
