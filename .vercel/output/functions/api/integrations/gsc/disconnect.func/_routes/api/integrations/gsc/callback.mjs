import { defineHandler, getQuery, getRequestURL } from "../../../../_libs/h3.mjs";
import { sendRedirect } from "../../../../_libs/h32.mjs";
import { GSC_PROVIDER, getGoogleConfig, getServiceClient } from "../../../../_chunks/gsc.mjs";
import { getUserPlan, hasPlanAtLeast } from "../../../../_chunks/plans.mjs";
//#region server/routes/api/integrations/gsc/callback.get.ts
var callback_get_default = defineHandler(async (event) => {
	const query = getQuery(event);
	const origin = getRequestURL(event).origin;
	const fail = (message) => sendRedirect(event, `${origin}/integrations?gsc_error=${encodeURIComponent(message)}`, 302);
	if (query.error) return fail(`Google sign-in was cancelled or failed (${query.error}).`);
	if (!query.code || !query.state) return fail("Missing authorization code from Google. Please try connecting again.");
	const supabase = getServiceClient();
	const { data: userData, error: userError } = await supabase.auth.getUser(query.state);
	if (userError || !userData?.user) return fail("Your session expired during Google sign-in. Please sign in and try again.");
	const userId = userData.user.id;
	if (!hasPlanAtLeast(await getUserPlan(userId), "business_pro")) return fail("Google Search Console visibility analysis requires the Business Pro plan ($15/month). Upgrade at /pricing, then connect again.");
	const { clientId, clientSecret } = getGoogleConfig();
	const redirectUri = `${origin}/api/integrations/gsc/callback`;
	const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			code: query.code,
			client_id: clientId,
			client_secret: clientSecret,
			redirect_uri: redirectUri,
			grant_type: "authorization_code"
		})
	});
	const tokens = await tokenRes.json().catch(() => ({}));
	if (!tokenRes.ok || !tokens.access_token) {
		const message = tokens.error_description || tokens.error || `Token exchange failed (${tokenRes.status})`;
		await supabase.from("integrations").update({
			status: "error",
			last_error: message.slice(0, 500),
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("user_id", userId).eq("provider", GSC_PROVIDER);
		return fail(`Could not complete Google sign-in: ${message}`);
	}
	let googleEmail = null;
	try {
		const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` } });
		if (profileRes.ok) googleEmail = (await profileRes.json()).email || null;
	} catch {}
	const expiresAt = new Date(Date.now() + (tokens.expires_in || 3600) * 1e3).toISOString();
	const { error: updateError } = await supabase.from("integrations").update({
		status: "connected",
		access_token: tokens.access_token,
		refresh_token: tokens.refresh_token || void 0,
		token_expires_at: expiresAt,
		google_email: googleEmail,
		connected_at: (/* @__PURE__ */ new Date()).toISOString(),
		last_error: null,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("user_id", userId).eq("provider", GSC_PROVIDER);
	if (updateError) return fail(`Connected to Google but could not save the connection: ${updateError.message}`);
	return sendRedirect(event, `${origin}/integrations?gsc_connected=1`, 302);
});
//#endregion
export { callback_get_default as default };
