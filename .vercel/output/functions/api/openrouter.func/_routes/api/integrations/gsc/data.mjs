import { defineHandler } from "../../../../_libs/h3.mjs";
import { createError, readBody } from "../../../../_libs/h32.mjs";
import { getIntegrationRow, googleFetch, verifyUser } from "../../../../_chunks/gsc.mjs";
import { requirePlan } from "../../../../_chunks/plans.mjs";
//#region server/routes/api/integrations/gsc/data.post.ts
function isoDate(d) {
	return d.toISOString().slice(0, 10);
}
function normalizeRows(rows, keyName) {
	return (rows || []).map((r) => ({
		key: r.keys?.[0] ?? "",
		clicks: r.clicks ?? 0,
		impressions: r.impressions ?? 0,
		ctr: r.ctr ?? 0,
		position: r.position ?? 0
	}));
}
var data_post_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	await requirePlan(userId, "business_pro");
	const body = await readBody(event);
	const row = await getIntegrationRow(userId);
	if (!row || row.status !== "connected") throw createError({
		statusCode: 404,
		statusMessage: "Google Search Console is not connected"
	});
	if (!row.property_id) throw createError({
		statusCode: 400,
		statusMessage: "No Search Console property selected yet"
	});
	const today = /* @__PURE__ */ new Date();
	const defaultEnd = new Date(today);
	defaultEnd.setDate(today.getDate() - 2);
	const defaultStart = new Date(defaultEnd);
	defaultStart.setDate(defaultEnd.getDate() - 27);
	const dateRe = /^\d{4}-\d{2}-\d{2}$/;
	const startDate = body?.startDate && dateRe.test(body.startDate) ? body.startDate : isoDate(defaultStart);
	const endDate = body?.endDate && dateRe.test(body.endDate) ? body.endDate : isoDate(defaultEnd);
	const base = `/webmasters/v3/sites/${encodeURIComponent(row.property_id)}/searchAnalytics/query`;
	const query = async (dimensions, rowLimit = 25) => {
		return (await googleFetch(userId, base, {
			method: "POST",
			body: JSON.stringify({
				startDate,
				endDate,
				dimensions,
				rowLimit,
				dataState: "final"
			})
		})).rows || [];
	};
	const [totalsRows, queryRows, pageRows, dateRows] = await Promise.all([
		query([], 1),
		query(["query"], 25),
		query(["page"], 25),
		query(["date"], 100)
	]);
	const totals = totalsRows[0] || {
		clicks: 0,
		impressions: 0,
		ctr: 0,
		position: 0
	};
	return {
		property: row.property_name || row.property_id,
		property_id: row.property_id,
		startDate,
		endDate,
		totals: {
			clicks: totals.clicks ?? 0,
			impressions: totals.impressions ?? 0,
			ctr: totals.ctr ?? 0,
			position: totals.position ?? 0
		},
		topQueries: normalizeRows(queryRows, "query"),
		topPages: normalizeRows(pageRows, "page"),
		daily: normalizeRows(dateRows, "date")
	};
});
//#endregion
export { data_post_default as default };
