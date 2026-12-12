import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser } from "../../../../utils/gsc";
import { getSubscriptionRow, paddleFetch } from "../../../../utils/paddle";

// Cancels the user's Paddle subscription at the end of the current billing
// period. The local record is updated by the verified webhook
// (subscription.updated / subscription.canceled), not here.
export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const subscription = await getSubscriptionRow(userId);

  const subscriptionId = subscription?.provider_subscription_id;
  if (!subscriptionId) {
    throw createError({
      statusCode: 404,
      statusMessage: "No active Paddle subscription found for your account.",
    });
  }

  await paddleFetch(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      cancellation: { effective_from: "next_billing_period" },
    }),
  });

  return { ok: true };
});
