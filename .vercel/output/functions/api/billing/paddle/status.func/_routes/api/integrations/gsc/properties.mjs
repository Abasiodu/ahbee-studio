import { defineHandler } from "../../../../_libs/h3.mjs";
import { googleFetch, verifyUser } from "../../../../_chunks/gsc.mjs";
import { requirePlan } from "../../../../_chunks/plans.mjs";
//#region server/routes/api/integrations/gsc/properties.get.ts
var properties_get_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	await requirePlan(userId, "business_pro");
	return { sites: ((await googleFetch(userId, "/webmasters/v3/sites")).siteEntry || []).map((s) => ({
		siteUrl: s.siteUrl,
		permissionLevel: s.permissionLevel
	})) };
});
//#endregion
export { properties_get_default as default };
