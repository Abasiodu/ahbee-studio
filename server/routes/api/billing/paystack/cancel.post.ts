import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../../utils/gsc";
import { getSubscriptionRow, paystackFetch } from "../../../../utils/paystack";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getSubscriptionRow(userId);
  const code =
    row?.paystack_subscription_code || row?.provider_subscription_id || null;
  if (!code) {
    throw createError({
      statusCode: 400,
      statusMessage: "No active Paystack subscription found for this account.",
    });
  }

  // Paystack needs code + token (email_token) to disable a subscription.
  let disabled = false;
  try {
    const sub = await paystackFetch(`/subscription/${encodeURIComponent(code)}`);
    const email = sub?.data?.customer?.email;
    const token = sub?.data?.email_token;
    if (email && token) {
      await paystackFetch("/subscription/disable", {
        method: "POST",
        body: JSON.stringify({ code, token }),
      });
      disabled = true;
    }
  } catch {
    disabled = false; // local cancellation below still applies; webhook confirms
  }

  const supabase = getServiceClient();
  await supabase
    .from("subscriptions")
    .update({
      cancel_at_period_end: true,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  return { ok: true, cancelAtPeriodEnd: true, paystackDisabled: disabled };
});
