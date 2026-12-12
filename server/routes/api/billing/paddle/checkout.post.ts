import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../../utils/gsc";
import { PLANS, paddleFetch, type PlanKey } from "../../../../utils/paddle";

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

  // Reuse the customer's existing Paddle customer record when available so
  // upgrades/downgrades stay attached to the same billing account.
  const { data: existingSub } = await supabase
    .from("subscriptions")
    .select("paddle_customer_id")
    .eq("user_id", userId)
    .maybeSingle();

  const transactionPayload: Record<string, any> = {
    items: [{ price_id: plan.priceId, quantity: 1 }],
    custom_data: { user_id: userId, plan: planKey },
  };
  if (existingSub?.paddle_customer_id) {
    transactionPayload.customer_id = existingSub.paddle_customer_id;
  } else if (email) {
    transactionPayload.customer = { email };
  }

  const transaction = await paddleFetch("/transactions", {
    method: "POST",
    body: JSON.stringify(transactionPayload),
  });

  const checkoutUrl: string | null = transaction?.checkout?.url || null;
  if (!checkoutUrl) {
    throw createError({
      statusCode: 502,
      statusMessage: "Paddle did not return a checkout URL. Please try again.",
    });
  }

  return {
    checkoutUrl,
    transactionId: transaction?.id || null,
    plan: planKey,
  };
});
