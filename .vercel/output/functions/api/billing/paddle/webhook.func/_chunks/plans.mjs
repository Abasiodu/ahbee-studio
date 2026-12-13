import { createError } from "../_libs/h32.mjs";
import { getServiceClient } from "./gsc.mjs";
//#region server/utils/plans.ts
var PLAN_RANK = {
	free: 0,
	growth: 1,
	business_pro: 2
};
var PLAN_LABELS = {
	free: "Free",
	growth: "Growth",
	business_pro: "Business Pro"
};
function normalizePlan(plan) {
	if (plan === "growth" || plan === "business_pro") return plan;
	return "free";
}
function isPlanActive(row) {
	if (!row) return false;
	const status = String(row.status || "").toLowerCase();
	if (status !== "active" && status !== "past_due") return false;
	if (!row.current_period_end) return status === "active";
	return new Date(row.current_period_end).getTime() > Date.now();
}
/** Effective plan for a user, derived only from the webhook-written subscriptions row. */
async function getUserPlan(userId) {
	const { data, error } = await getServiceClient().from("subscriptions").select("plan, status, current_period_end").eq("user_id", userId).maybeSingle();
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	if (!data || !isPlanActive(data)) return "free";
	return normalizePlan(data.plan);
}
function hasPlanAtLeast(plan, minimum) {
	return PLAN_RANK[plan] >= PLAN_RANK[minimum];
}
/**
* Throws a 403 with an upgrade message when the user's plan is below the
* required tier. Returns the user's effective plan otherwise.
*/
async function requirePlan(userId, minimum) {
	const plan = await getUserPlan(userId);
	if (!hasPlanAtLeast(plan, minimum)) {
		PLAN_LABELS[minimum];
		throw createError({
			statusCode: 403,
			statusMessage: minimum === "business_pro" ? `This feature requires the Business Pro plan ($15/month). Upgrade at /pricing to unlock it.` : `This feature requires the Growth plan ($10/month) or Business Pro. Upgrade at /pricing to unlock it.`
		});
	}
	return plan;
}
function currentMonthKey() {
	const now = /* @__PURE__ */ new Date();
	return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}
/**
* Counts one AI generation against the Free plan's monthly limit.
* Paid plans are unlimited. Throws 403 once the Free limit is reached.
* Returns the usage count after incrementing (null for paid plans).
*/
async function consumeFreeAiUsage(userId, plan) {
	if (plan !== "free") return null;
	const supabase = getServiceClient();
	const month = currentMonthKey();
	const { data: row } = await supabase.from("ai_usage").select("count, month").eq("user_id", userId).maybeSingle();
	const currentCount = row && row.month === month ? Number(row.count || 0) : 0;
	if (currentCount >= 20) throw createError({
		statusCode: 403,
		statusMessage: `You have used your Free plan's 20 AI generations for this month. Upgrade to Growth ($10/month) for unlimited AI usage.`
	});
	const nextCount = currentCount + 1;
	const { error } = await supabase.from("ai_usage").upsert({
		user_id: userId,
		month,
		count: nextCount,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "user_id" });
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	return nextCount;
}
//#endregion
export { consumeFreeAiUsage, getUserPlan, hasPlanAtLeast, normalizePlan, requirePlan };
