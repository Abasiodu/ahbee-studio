import { defineHandler } from "../../../../_libs/h3.mjs";
import { createError, readBody } from "../../../../_libs/h32.mjs";
import { GSC_PROVIDER, getServiceClient, verifyUser } from "../../../../_chunks/gsc.mjs";
import { requirePlan } from "../../../../_chunks/plans.mjs";
//#region server/routes/api/integrations/gsc/select-property.post.ts
var select_property_post_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	await requirePlan(userId, "business_pro");
	const body = await readBody(event);
	if (!body?.propertyId) throw createError({
		statusCode: 400,
		statusMessage: "propertyId is required"
	});
	const { error } = await getServiceClient().from("integrations").update({
		property_id: body.propertyId,
		property_name: body.propertyName || body.propertyId,
		status: "connected",
		last_error: null,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("user_id", userId).eq("provider", GSC_PROVIDER);
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	return {
		ok: true,
		property_id: body.propertyId
	};
});
//#endregion
export { select_property_post_default as default };
