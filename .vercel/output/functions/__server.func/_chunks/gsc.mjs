import { createError, getRequestHeader } from "../_libs/h32.mjs";
import { createClient } from "../_libs/supabase__supabase-js.mjs";
//#region server/utils/gsc.ts
var GSC_PROVIDER = "google_search_console";
var GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
function getGoogleConfig() {
	const clientId = process.env.GOOGLE_CLIENT_ID;
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
	if (!clientId || !clientSecret) throw createError({
		statusCode: 503,
		statusMessage: "Google Search Console is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables."
	});
	return {
		clientId,
		clientSecret
	};
}
function getServiceClient() {
	const url = process.env.SUPABASE_URL;
	const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
	if (!url || !serviceKey) throw createError({
		statusCode: 503,
		statusMessage: "Server database credentials are not configured."
	});
	return createClient(url, serviceKey, { auth: {
		persistSession: false,
		autoRefreshToken: false
	} });
}
async function verifyUser(event) {
	const token = (getRequestHeader(event, "authorization") || "").replace(/^Bearer\s+/i, "").trim();
	if (!token) throw createError({
		statusCode: 401,
		statusMessage: "Authentication required"
	});
	const { data, error } = await getServiceClient().auth.getUser(token);
	if (error || !data?.user) throw createError({
		statusCode: 401,
		statusMessage: "Invalid or expired session"
	});
	return data.user.id;
}
async function getIntegrationRow(userId) {
	const { data, error } = await getServiceClient().from("integrations").select("*").eq("user_id", userId).eq("provider", GSC_PROVIDER).maybeSingle();
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	return data;
}
async function setIntegrationError(userId, message) {
	await getServiceClient().from("integrations").update({
		status: "error",
		last_error: message.slice(0, 500),
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("user_id", userId).eq("provider", GSC_PROVIDER);
}
async function refreshAccessToken(refreshToken) {
	const { clientId, clientSecret } = getGoogleConfig();
	const res = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			client_id: clientId,
			client_secret: clientSecret,
			refresh_token: refreshToken,
			grant_type: "refresh_token"
		})
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok || !data.access_token) throw createError({
		statusCode: 502,
		statusMessage: `Google token refresh failed: ${data.error_description || data.error || res.status}`
	});
	const expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1e3).toISOString();
	return {
		accessToken: data.access_token,
		expiresAt
	};
}
async function getValidAccessToken(userId) {
	const row = await getIntegrationRow(userId);
	if (!row) throw createError({
		statusCode: 404,
		statusMessage: "Google Search Console is not connected"
	});
	const now = Date.now();
	const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
	if (row.access_token && expiresAt - now > 6e4) return row.access_token;
	if (!row.refresh_token) {
		await setIntegrationError(userId, "Access token expired and no refresh token is available. Please reconnect.");
		throw createError({
			statusCode: 401,
			statusMessage: "Google connection expired. Please reconnect Search Console."
		});
	}
	try {
		const { accessToken, expiresAt: newExpiry } = await refreshAccessToken(row.refresh_token);
		await getServiceClient().from("integrations").update({
			access_token: accessToken,
			token_expires_at: newExpiry,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("user_id", userId).eq("provider", GSC_PROVIDER);
		return accessToken;
	} catch (err) {
		await setIntegrationError(userId, err?.statusMessage || err?.message || "Token refresh failed");
		throw err;
	}
}
async function googleFetch(userId, path, init) {
	const accessToken = await getValidAccessToken(userId);
	const res = await fetch(`https://searchconsole.googleapis.com${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
			...init?.headers || {}
		}
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		const message = data?.error?.message || `Google API error (${res.status})`;
		if (res.status === 401 || res.status === 403) await setIntegrationError(userId, message);
		throw createError({
			statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
			statusMessage: message
		});
	}
	return data;
}
function toPublicStatus(row) {
	if (!row) return null;
	return {
		id: row.id,
		provider: row.provider,
		status: row.status,
		connected_at: row.connected_at,
		property_id: row.property_id,
		property_name: row.property_name,
		google_email: row.google_email,
		last_error: row.last_error,
		updated_at: row.updated_at
	};
}
//#endregion
export { GSC_PROVIDER, GSC_SCOPE, getGoogleConfig, getIntegrationRow, getServiceClient, googleFetch, toPublicStatus, verifyUser };
