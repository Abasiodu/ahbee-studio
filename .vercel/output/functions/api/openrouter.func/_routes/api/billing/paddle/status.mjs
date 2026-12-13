import { defineHandler } from "../../../../_libs/h3.mjs";
import { verifyUser } from "../../../../_chunks/gsc.mjs";
import { getSubscriptionRow, isPremiumActive } from "../../../../_chunks/paddle.mjs";
import { normalizePlan } from "../../../../_chunks/plans.mjs";
//#region server/routes/api/billing/paddle/status.get.ts
var status_get_default = defineHandler(async (event) => {
	const row = await getSubscriptionRow(await verifyUser(event));
	if (!row) return {
		plan: "free",
		status: "inactive",
		provider: null,
		currentPeriodStart: null,
		currentPeriodEnd: null,
		cancelAtPeriodEnd: false,
		isPremium: false
	};
	const premium = isPremiumActive(row);
	return {
		plan: premium ? normalizePlan(row.plan) : "free",
		status: row.status,
		provider: row.provider,
		currentPeriodStart: row.current_period_start,
		currentPeriodEnd: row.current_period_end,
		cancelAtPeriodEnd: row.cancel_at_period_end,
		isPremium: premium
	};
});
//#endregion
export { status_get_default as default };
