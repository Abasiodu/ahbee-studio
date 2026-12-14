import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../../utils/gsc";
import { getSubscriptionRow, paystackFetch } from "../../../../utils/paystack";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getSubscriptionRow(userId);

  if (!row?.provider_subscription_id) {
    throw createError({
      statusCode: 400,
      statusMessage: "No active Paystack subscription found for this account.",
    });
  }

  // Disable the Paystack subscription (stop future charges)
  try {
    await paystackFetch(`/subscription/${row.provider_subscription_id}/disable`, {
      method: "POST",
    });
  } catch {
    // Non-fatal: we still mark it locally below
  }

  // Mark locally so access ends at period end
  const supabase = getServiceClient();
  await supabase
    .from("subscriptions")
    .update({
      cancel_at_period_end: true,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  return {
    ok: true,
    cancelAtPeriodEnd: true,
  };
});
