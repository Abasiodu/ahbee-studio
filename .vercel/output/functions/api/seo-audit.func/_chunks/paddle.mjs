import { createError } from "../_libs/h32.mjs";
import { getServiceClient } from "./gsc.mjs";
import { createHmac, timingSafeEqual } from "node:crypto";
//#region server/utils/paddle.ts
var PADDLE_PROVIDER = "paddle";
var PADDLE_API_BASE = "https://api.paddle.com";
var PLANS = {
	growth: {
		key: "growth",
		name: "Growth",
		priceId: "pri_01m9npn2nmzbfdnxb28fde4s3a",
		amountCents: 1e3
	},
	business_pro: {
		key: "business_pro",
		name: "Business Pro",
		priceId: "pri_01m9npqxkad4bz8tr284ns2s1r",
		amountCents: 1500
	}
};
function planKeyFromPriceId(priceId) {
	if (!priceId) return null;
	if (priceId === PLANS.growth.priceId) return "growth";
	if (priceId === PLANS.business_pro.priceId) return "business_pro";
	return null;
}
function getPaddleConfig() {
	const apiKey = process.env.PADDLE_API_KEY;
	const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
	if (!apiKey) throw createError({
		statusCode: 503,
		statusMessage: "Paddle is not configured on the server. Set PADDLE_API_KEY environment variable."
	});
	return {
		apiKey,
		webhookSecret: webhookSecret || ""
	};
}
async function paddleFetch(path, init = {}) {
	const { apiKey } = getPaddleConfig();
	const res = await fetch(`${PADDLE_API_BASE}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
			...init.headers || {}
		}
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw createError({
		statusCode: 502,
		statusMessage: data?.error?.detail || data?.error?.message || `Paddle API error (${res.status})`
	});
	return data?.data ?? data;
}
/**
* Verify a Paddle webhook signature.
* Header format: "ts=<unix_seconds>;h1=<hex_hmac_sha256>"
* Signed payload: `${ts}:${rawBody}` keyed with the webhook signing secret.
*/
function verifyPaddleSignature(rawBody, signatureHeader, secret) {
	if (!signatureHeader || !secret) return false;
	const parts = signatureHeader.split(";").map((p) => p.trim());
	const tsPart = parts.find((p) => p.startsWith("ts="));
	const h1Part = parts.find((p) => p.startsWith("h1="));
	if (!tsPart || !h1Part) return false;
	const ts = tsPart.slice(3);
	const h1 = h1Part.slice(3);
	if (!ts || !h1) return false;
	const tsNum = Number(ts);
	if (!Number.isFinite(tsNum)) return false;
	const nowSec = Math.floor(Date.now() / 1e3);
	if (Math.abs(nowSec - tsNum) > 300) return false;
	const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest("hex");
	const a = Buffer.from(expected, "utf8");
	const b = Buffer.from(h1, "utf8");
	if (a.length !== b.length) return false;
	return timingSafeEqual(a, b);
}
function mapPaddleStatus(paddleStatus) {
	switch ((paddleStatus || "").toLowerCase()) {
		case "active":
		case "trialing": return "active";
		case "past_due": return "past_due";
		case "paused": return "paused";
		case "canceled": return "canceled";
		default: return "inactive";
	}
}
function isPremiumActive(row) {
	if (!row) return false;
	const status = String(row.status || "").toLowerCase();
	if (status !== "active" && status !== "past_due") return false;
	if (!row.current_period_end) return status === "active";
	return new Date(row.current_period_end).getTime() > Date.now();
}
async function getSubscriptionRow(userId) {
	const { data, error } = await getServiceClient().from("subscriptions").select("*").eq("user_id", userId).maybeSingle();
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	return data;
}
async function findUserIdByPaddleCustomer(customerId) {
	if (!customerId) return null;
	const { data } = await getServiceClient().from("subscriptions").select("user_id").eq("paddle_customer_id", customerId).maybeSingle();
	return data?.user_id || null;
}
async function findUserIdByPaddleSubscription(subscriptionId) {
	if (!subscriptionId) return null;
	const { data } = await getServiceClient().from("subscriptions").select("user_id").eq("paddle_subscription_id", subscriptionId).maybeSingle();
	return data?.user_id || null;
}
async function upsertSubscriptionFromPaddle(params) {
	const { userId, paddleSubscription: sub } = params;
	const supabase = getServiceClient();
	const firstItem = (Array.isArray(sub?.items) ? sub.items : [])[0] || {};
	const priceId = firstItem?.price?.id || firstItem?.price_id || null;
	const plan = planKeyFromPriceId(priceId) || "free";
	const paddleStatus = sub?.status || null;
	const status = mapPaddleStatus(paddleStatus);
	const customerId = sub?.customer_id || null;
	const subscriptionId = sub?.id || null;
	const currentPeriodEnd = sub?.current_period_end || sub?.next_billed_at || null;
	const payload = {
		user_id: userId,
		plan,
		status,
		provider: PADDLE_PROVIDER,
		provider_customer_id: customerId,
		provider_subscription_id: subscriptionId,
		paddle_customer_id: customerId,
		paddle_subscription_id: subscriptionId,
		paddle_status: paddleStatus,
		paddle_price_id: priceId,
		current_period_start: sub?.current_period_start || null,
		current_period_end: currentPeriodEnd,
		cancel_at_period_end: Boolean(sub?.scheduled_change?.action === "cancel"),
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	};
	const { data, error } = await supabase.from("subscriptions").upsert(payload, { onConflict: "user_id" }).select("*").single();
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	return data;
}
async function recordBillingFromTransaction(params) {
	const { userId, transaction: tx } = params;
	if (!tx?.id) return null;
	const supabase = getServiceClient();
	const details = tx.details || {};
	const first = (Array.isArray(details.line_items) ? details.line_items : [])[0] || {};
	const totals = details.totals || {};
	const amountCents = typeof totals.total === "string" ? parseInt(totals.total, 10) : null;
	const currency = totals.currency_code || tx.currency_code || null;
	const description = first?.product?.name || (first?.price_id ? `Subscription payment (${first.price_id})` : "Subscription payment");
	const payload = {
		user_id: userId,
		provider: PADDLE_PROVIDER,
		provider_invoice_id: tx.invoice_id || null,
		paddle_transaction_id: tx.id,
		paddle_subscription_id: tx.subscription_id || null,
		paddle_customer_id: tx.customer_id || null,
		amount_cents: Number.isFinite(amountCents) ? amountCents : null,
		currency,
		status: tx.status || null,
		description,
		invoice_url: tx.invoice_url || null,
		issued_at: tx.created_at || null
	};
	const { data, error } = await supabase.from("billing_history").upsert(payload, { onConflict: "paddle_transaction_id" }).select("*").single();
	if (error) {
		if (String(error.message || "").includes("duplicate") || error.code === "23505") return null;
		throw createError({
			statusCode: 500,
			statusMessage: `Database error: ${error.message}`
		});
	}
	return data;
}
async function claimWebhookEvent(params) {
	const { error } = await getServiceClient().from("paddle_webhook_events").insert({
		event_id: params.eventId,
		event_type: params.eventType,
		paddle_subscription_id: params.paddleSubscriptionId || null,
		paddle_transaction_id: params.paddleTransactionId || null,
		paddle_customer_id: params.paddleCustomerId || null,
		user_id: params.userId || null
	});
	if (error) {
		if (error.code === "23505") return false;
		throw createError({
			statusCode: 500,
			statusMessage: `Database error: ${error.message}`
		});
	}
	return true;
}
//#endregion
export { PLANS, claimWebhookEvent, findUserIdByPaddleCustomer, findUserIdByPaddleSubscription, getPaddleConfig, getSubscriptionRow, isPremiumActive, paddleFetch, recordBillingFromTransaction, upsertSubscriptionFromPaddle, verifyPaddleSignature };
