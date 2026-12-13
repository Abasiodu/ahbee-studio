import { defineHandler } from "../../../../_libs/h3.mjs";
import { createError } from "../../../../_libs/h32.mjs";
import { getServiceClient, verifyUser } from "../../../../_chunks/gsc.mjs";
import { getSubscriptionRow, paddleFetch, upsertSubscriptionFromPaddle } from "../../../../_chunks/paddle.mjs";
//#region server/routes/api/billing/paddle/cancel.post.ts
var cancel_post_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	const row = await getSubscriptionRow(userId);
	if (!row?.paddle_subscription_id) throw createError({
		statusCode: 400,
		statusMessage: "No active Paddle subscription found for this account."
	});
	const subscription = await paddleFetch(`/subscriptions/${row.paddle_subscription_id}/cancel`, {
		method: "POST",
		body: JSON.stringify({
			effective_from: "next_billing_period",
			reason: "Cancelled by user from Ahbee AI settings"
		})
	});
	try {
		await upsertSubscriptionFromPaddle({
			userId,
			paddleSubscription: subscription
		});
	} catch {
		await getServiceClient().from("subscriptions").update({
			cancel_at_period_end: true,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("user_id", userId);
	}
	return {
		ok: true,
		status: subscription?.status || null,
		cancelAtPeriodEnd: Boolean(subscription?.scheduled_change?.action === "cancel"),
		currentPeriodEnd: subscription?.current_period_end || null
	};
});
//#endregion
export { cancel_post_default as default };
