import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser } from "../../../../utils/gsc";
import { getSubscriptionRow, paddleFetch } from "../../../../utils/paddle";

// Creates a Paddle customer portal session so the user can update their
// payment method, view invoices, or cancel — all inside Paddle's secure UI.
export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const subscription = await getSubscriptionRow(userId);

  const customerId = subscription?.provider_customer_id;
  if (!customerId) {
    throw createError({
      statusCode: 404,
      statusMessage: "No Paddle customer found for your account yet. Subscribe to a plan first.",
    });
  }

  const session = await paddleFetch("/customers/authenticated-portal-sessions", {
    method: "POST",
    body: JSON.stringify({ customer_id: customerId }),
  });

  const portalUrl = session?.urls?.general?.overview;
  if (!portalUrl) {
    throw createError({
      statusCode: 502,
      statusMessage: "Paddle did not return a portal URL. Please try again.",
    });
  }

  return { portalUrl };
});
