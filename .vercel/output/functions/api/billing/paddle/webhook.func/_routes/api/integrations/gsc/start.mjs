import { defineHandler, getQuery } from "../../../../_libs/h3.mjs";
import { createError, sendRedirect } from "../../../../_libs/h32.mjs";
import { GSC_PROVIDER, GSC_SCOPE, getGoogleConfig, getServiceClient } from "../../../../_chunks/gsc.mjs";
import { requirePlan } from "../../../../_chunks/plans.mjs";
//#region server/routes/api/integrations/gsc/start.get.ts
var start_get_default = defineHandler(async (event) => {
	const { clientId } = getGoogleConfig();
	const query = getQuery(event);
	const token = query.token;
	if (!token) throw createError({
		statusCode: 401,
		statusMessage: "Authentication required"
	});
	const supabase = getServiceClient();
	const { data, error } = await supabase.auth.getUser(token);
	if (error || !data?.user) throw createError({
		statusCode: 401,
		statusMessage: "Invalid or expired session"
	});
	const userId = data.user.id;
	await requirePlan(userId, "business_pro");
	const { error: upsertError } = await supabase.from("integrations").upsert({
		user_id: userId,
		provider: GSC_PROVIDER,
		status: "pending",
		last_error: null,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "user_id,provider" });
	if (upsertError) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${upsertError.message}`
	});
	const redirectUri = `${query.origin && /^https?:\/\//.test(query.origin) ? query.origin : ""}/api/integrations/gsc/callback`;
	return sendRedirect(event, `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
		client_id: clientId,
		redirect_uri: redirectUri,
		response_type: "code",
		scope: GSC_SCOPE,
		access_type: "offline",
		prompt: "consent",
		state: token
	}).toString()}`, 302);
});
//#endregion
export { start_get_default as default };
