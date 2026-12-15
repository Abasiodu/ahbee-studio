import { defineHandler } from "nitro";
import { readBody, createError, getRequestURL } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../../utils/gsc";
import {
  PLANS,
  PAYSTACK_ALL_CHANNELS,
  paystackFetch,
  ensurePaystackPlanCode,
  getSubscriptionRow,
  isPremiumActive,
  type PlanKey,
} from "../../../../utils/paystack";
import { normalizePlan } from "../../../../utils/plans";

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

  // Never sell the plan the customer already has (enforced server-side too).
  const existing = await getSubscriptionRow(userId);
  if (
    existing &&
    isPremiumActive(existing) &&
    normalizePlan(existing.plan) === planKey
  ) {
    throw createError({
      statusCode: 409,
      statusMessage: `You are already on the ${PLANS[planKey].name} plan.`,
    });
  }

  const supabase = getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData?.user?.email) {
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }

  const plan = PLANS[planKey];
  const planCode = await ensurePaystackPlanCode(planKey);
  const origin = getRequestURL(event).origin;
  const reference = `ahbee_${planKey}_${userId}_${Date.now()}`;

  const transaction = await paystackFetch("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: userData.user.email,
      amount: plan.amountKobo,
      currency: plan.currency,
      plan: planCode, // <-- recurring monthly subscription
      // Show every bank and payment method Paystack supports (card, bank
      // transfer, USSD, QR, mobile money) — never a limited subset.
      channels: [...PAYSTACK_ALL_CHANNELS],
      reference,
      callback_url: `${origin}/api/billing/paystack/verify`,
      metadata: {
        user_id: userId,
        plan: planKey,
        plan_code: planCode,
      },
    }),
  });

  const authorizationUrl: string | null = transaction?.data?.authorization_url || null;
  if (!authorizationUrl) {
    throw createError({
      statusCode: 502,
      statusMessage: "Paystack did not return a checkout URL. Please try again.",
    });
  }

  return { authorizationUrl, reference, plan: planKey };
});
