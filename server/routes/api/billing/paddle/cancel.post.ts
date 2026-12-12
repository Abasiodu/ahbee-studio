import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../../utils/gsc";
import { getSubscriptionRow, paddleFetch, upsertSubscriptionFromPaddle } from "../../../../utils/paddle";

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

  // Reflect the scheduled cancellation immediately (access continues until
  // the paid period ends); the webhook confirms the final state later.
  try {
    await upsertSubscriptionFromPaddle({ userId, paddleSubscription: subscription });
  } catch {
    // Non-fatal: the webhook will sync the same state when Paddle confirms.
    const supabase = getServiceClient();
    await supabase
      .from("subscriptions")
      .update({
        cancel_at_period_end: true,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);
  }

  return {
    ok: true,
    status: subscription?.status || null,
    cancelAtPeriodEnd: Boolean(subscription?.scheduled_change?.action === "cancel"),
    currentPeriodEnd: subscription?.current_period_end || null,
  };
});
