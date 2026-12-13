import { defineHandler } from "../../../../_libs/h3.mjs";
import { createError, getRequestHeader, readRawBody } from "../../../../_libs/h32.mjs";
import { getServiceClient } from "../../../../_chunks/gsc.mjs";
import { claimWebhookEvent, findUserIdByPaddleCustomer, findUserIdByPaddleSubscription, getPaddleConfig, paddleFetch, recordBillingFromTransaction, upsertSubscriptionFromPaddle, verifyPaddleSignature } from "../../../../_chunks/paddle.mjs";
//#region server/routes/api/billing/paddle/webhook.post.ts
async function resolveUserIdForSubscription(subscription) {
	const fromCustomData = subscription?.custom_data?.user_id;
	if (typeof fromCustomData === "string" && fromCustomData) return fromCustomData;
	const bySubscription = await findUserIdByPaddleSubscription(subscription?.id);
	if (bySubscription) return bySubscription;
	const byCustomer = await findUserIdByPaddleCustomer(subscription?.customer_id);
	if (byCustomer) return byCustomer;
	return null;
}
async function resolveUserIdForTransaction(transaction) {
	const fromCustomData = transaction?.custom_data?.user_id;
	if (typeof fromCustomData === "string" && fromCustomData) return fromCustomData;
	const bySubscription = await findUserIdByPaddleSubscription(transaction?.subscription_id);
	if (bySubscription) return bySubscription;
	const byCustomer = await findUserIdByPaddleCustomer(transaction?.customer_id);
	if (byCustomer) return byCustomer;
	return null;
}
async function syncSubscription(subscriptionId, userIdHint) {
	const subscription = await paddleFetch(`/subscriptions/${subscriptionId}`);
	const userId = userIdHint || await resolveUserIdForSubscription(subscription);
	if (!userId) return null;
	return upsertSubscriptionFromPaddle({
		userId,
		paddleSubscription: subscription
	});
}
var webhook_post_default = defineHandler(async (event) => {
	const { webhookSecret } = getPaddleConfig();
	if (!webhookSecret) throw createError({
		statusCode: 503,
		statusMessage: "Paddle webhook secret is not configured. Set PADDLE_WEBHOOK_SECRET environment variable."
	});
	const rawBody = await readRawBody(event);
	if (rawBody == null) throw createError({
		statusCode: 400,
		statusMessage: "Missing request body"
	});
	const bodyText = typeof rawBody === "string" ? rawBody : new TextDecoder().decode(rawBody);
	if (!verifyPaddleSignature(bodyText, getRequestHeader(event, "paddle-signature"), webhookSecret)) throw createError({
		statusCode: 401,
		statusMessage: "Invalid webhook signature"
	});
	let payload;
	try {
		payload = JSON.parse(bodyText);
	} catch {
		throw createError({
			statusCode: 400,
			statusMessage: "Invalid JSON body"
		});
	}
	const eventId = payload?.event_id || "";
	const eventType = payload?.event_type || "";
	const data = payload?.data || {};
	if (!eventId) throw createError({
		statusCode: 400,
		statusMessage: "Missing event_id"
	});
	const paddleSubscriptionId = data?.id && eventType.startsWith("subscription.") ? data.id : data?.subscription_id || null;
	const paddleTransactionId = data?.id && eventType.startsWith("transaction.") ? data.id : null;
	const paddleCustomerId = data?.customer_id || null;
	let userId = null;
	if (eventType.startsWith("subscription.")) userId = await resolveUserIdForSubscription(data);
	else if (eventType.startsWith("transaction.")) userId = await resolveUserIdForTransaction(data);
	if (!await claimWebhookEvent({
		eventId,
		eventType,
		paddleSubscriptionId,
		paddleTransactionId,
		paddleCustomerId,
		userId
	})) return {
		received: true,
		duplicate: true
	};
	try {
		if (eventType.startsWith("subscription.")) {
			const subscriptionId = data?.id;
			if (subscriptionId) await syncSubscription(subscriptionId, userId);
		} else if (eventType === "transaction.completed") {
			if (userId) await recordBillingFromTransaction({
				userId,
				transaction: data
			});
			const subscriptionId = data?.subscription_id;
			if (subscriptionId) await syncSubscription(subscriptionId, userId);
		} else if (eventType === "transaction.payment_failed") {
			if (userId) await recordBillingFromTransaction({
				userId,
				transaction: data
			});
			const subscriptionId = data?.subscription_id;
			if (subscriptionId) await syncSubscription(subscriptionId, userId);
		}
	} catch (err) {
		await getServiceClient().from("paddle_webhook_events").delete().eq("event_id", eventId);
		throw err;
	}
	return { received: true };
});
//#endregion
export { webhook_post_default as default };
