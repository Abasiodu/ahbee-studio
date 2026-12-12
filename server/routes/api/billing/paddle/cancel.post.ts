import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser } from "../../../../utils/gsc";
import { getSubscriptionRow, paddleFetch } from "../../../../utils/paddle";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getSubscriptionRow(userId);

  if (!row?.paddle_subscription_id) {
    throw createError({
      statusCode: 400,
      statusMessage: "No active Paddle subscription found for this account.",
    });
  }

  const subscription = await paddleFetch(
    `/subscriptions/${row.paddle_subscription_id}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({
        effective_from: "next_billing_period",
        reason: "Cancelled by user from Ahbee AI settings",
      }),
    }
  );

  return {
    ok: true,
    status: subscription?.status || null,
    cancelAtPeriodEnd: Boolean(subscription?.scheduled_change?.action === "cancel"),
    currentPeriodEnd: subscription?.current_period_end || null,
  };
});
