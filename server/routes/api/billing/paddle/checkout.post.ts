import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { getServiceClient, verifyUser } from "../../../../utils/gsc";
import {
  PLAN_PRICES,
  paddleFetch,
  type PlanKey,
} from "../../../../utils/paddle";

// Creates a Paddle Checkout transaction for the authenticated user.
// The Supabase user id is attached as custom_data so the webhook can link
// the resulting subscription back to this user. Premium is NEVER granted
// here — only the verified webhook activates a plan.
export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{ plan?: string }>(event);
  const plan = body?.plan as PlanKey | undefined;

  if (!plan || !(plan in PLAN_PRICES)) {
    throw createError({
      statusCode: 400,
      statusMessage: "plan must be 'growth' or 'business_pro'",
    });
  }

  const supabase = getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData?.user) {
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }
  const email = userData.user.email || undefined;

  const origin = new URL(event.node.req.url || "/", "http://localhost").origin;
  const successUrl = `${origin}/settings?checkout=success`;

  const transaction = await paddleFetch("/transactions", {
    method: "POST",
    body: JSON.stringify({
      items: [{ price_id: PLAN_PRICES[plan], quantity: 1 }],
      ...(email ? { customer: { email } } : {}),
      custom_data: { user_id: userId, plan },
      checkout: { url: successUrl },
    }),
  });

  const checkoutUrl = transaction?.checkout?.url;
  if (!checkoutUrl) {
    throw createError({
      statusCode: 502,
      statusMessage: "Paddle did not return a checkout URL. Please try again.",
    });
  }

  return { checkoutUrl, transactionId: transaction.id };
});
