import { defineHandler } from "nitro";
import { readBody, createError, getRequestURL } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../../utils/gsc";
import { PLANS, paystackFetch, type PlanKey } from "../../../../utils/paystack";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);

  const body = await readBody<{ plan?: string }>(event);
  const planKey = body?.plan as PlanKey | undefined;
  if (!planKey || !(planKey in PLANS)) {
    throw createError({
      statusCode: 400,
      statusMessage: "plan must be 'growth' or 'business_pro'",
    });
  }
  const plan = PLANS[planKey];

  const supabase = getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData?.user) {
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }
  const email = userData.user.email || undefined;

  const origin = getRequestURL(event).origin;
  const callbackUrl = `${origin}/api/billing/paystack/verify`;

  const transactionPayload = {
    email,
    amount: plan.amountKobo, // in kobo
    currency: "NGN",
    reference: `ahbee_${planKey}_${userId}_${Date.now()}`,
    callback_url: callbackUrl,
    metadata: {
      user_id: userId,
      plan: planKey,
    },
  };

  const transaction = await paystackFetch("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify(transactionPayload),
  });

  const authorizationUrl: string | null = transaction?.data?.authorization_url || null;
  const reference: string | null = transaction?.data?.reference || null;
  if (!authorizationUrl) {
    throw createError({
      statusCode: 502,
      statusMessage: "Paystack did not return a checkout URL. Please try again.",
    });
  }

  return {
    authorizationUrl,
    reference,
    plan: planKey,
  };
});
