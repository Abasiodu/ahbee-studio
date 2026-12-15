import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createError, getRequestHeader, getRequestURL } from "nitro/h3";

export const GSC_PROVIDER = "google_search_console";
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Google Search Console is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables.",
    });
  }
  return { clientId, clientSecret };
}

export function getServiceClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw createError({
      statusCode: 503,
      statusMessage: "Server database credentials are not configured.",
    });
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function verifyUser(event: any): Promise<string> {
  const authHeader = getRequestHeader(event, "authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  }
  const supabase = getServiceClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    // Log only the Supabase error message (never the token or keys) so a
    // server misconfiguration is distinguishable from a bad user session.
    console.error("[verifyUser] Supabase getUser failed:", error?.message || "no user returned");
    if (/api key|apikey/i.test(error?.message || "")) {
      throw createError({
        statusCode: 503,
        statusMessage: "Server authentication is misconfigured. Please contact support.",
      });
    }
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }
  return data.user.id;
}

export async function getIntegrationRow(userId: string) {
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("integrations")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", GSC_PROVIDER)
    .maybeSingle();
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return data;
}

export async function setIntegrationError(userId: string, message: string) {
  const supabase = getServiceClient();
  await supabase
    .from("integrations")
    .update({ status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", GSC_PROVIDER);
}

async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: string }> {
  const { clientId, clientSecret } = getGoogleConfig();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: `Google token refresh failed: ${data.error_description || data.error || res.status}`,
    });
  }
  const expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
  return { accessToken: data.access_token, expiresAt };
}

export async function getValidAccessToken(userId: string): Promise<string> {
  const row = await getIntegrationRow(userId);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: "Google Search Console is not connected" });
  }
  const now = Date.now();
  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  if (row.access_token && expiresAt - now > 60_000) {
    return row.access_token;
  }
  if (!row.refresh_token) {
    await setIntegrationError(userId, "Access token expired and no refresh token is available. Please reconnect.");
    throw createError({
      statusCode: 401,
      statusMessage: "Google connection expired. Please reconnect Search Console.",
    });
  }
  try {
    const { accessToken, expiresAt: newExpiry } = await refreshAccessToken(row.refresh_token);
    const supabase = getServiceClient();
    await supabase
      .from("integrations")
      .update({ access_token: accessToken, token_expires_at: newExpiry, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("provider", GSC_PROVIDER);
    return accessToken;
  } catch (err: any) {
    await setIntegrationError(userId, err?.statusMessage || err?.message || "Token refresh failed");
    throw err;
  }
}

export async function googleFetch(userId: string, path: string, init?: RequestInit): Promise<any> {
  const accessToken = await getValidAccessToken(userId);
  const res = await fetch(`https://searchconsole.googleapis.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Google API error (${res.status})`;
    if (res.status === 401 || res.status === 403) {
      await setIntegrationError(userId, message);
    }
    throw createError({ statusCode: res.status >= 400 && res.status < 600 ? res.status : 502, statusMessage: message });
  }
  return data;
}

/**
 * App origin used to build OAuth redirect URIs and post-OAuth redirects.
 * APP_ORIGIN (server env) wins when set; otherwise the request origin is
 * used. Never trust a client-supplied origin value.
 */
export function getAppOrigin(event: any): string {
  const allowed = (process.env.APP_ORIGIN || "").replace(/\/$/, "");
  if (allowed) return allowed;
  return getRequestURL(event).origin;
}

function hashState(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

/**
 * Mint a random single-use OAuth `state` nonce for the GSC flow. Only the
 * SHA-256 hash is stored (service-role-only table), so a database leak does
 * not reveal usable state values. The raw nonce is sent to Google as
 * `state` and echoed back to the callback — no session token is ever put
 * in a URL.
 */
export async function createOAuthState(userId: string): Promise<string> {
  const state = randomBytes(32).toString("base64url");
  const supabase = getServiceClient();
  const { error } = await supabase.from("gsc_oauth_states").insert({
    state_hash: hashState(state),
    user_id: userId,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) {
    console.error("[createOAuthState] insert failed:", error.message);
    throw createError({
      statusCode: 500,
      statusMessage: "Could not start Google sign-in. Please try again.",
    });
  }
  return state;
}

/**
 * Validate and consume an OAuth `state` nonce (single-use, 10-minute
 * expiry). Returns the owning user_id, or null when the state is unknown,
 * expired, or already used.
 */
export async function consumeOAuthState(state: string): Promise<string | null> {
  if (!state) return null;
  const supabase = getServiceClient();
  const stateHash = hashState(state);
  const { data, error } = await supabase
    .from("gsc_oauth_states")
    .select("user_id, expires_at")
    .eq("state_hash", stateHash)
    .maybeSingle();
  if (error) {
    console.error("[consumeOAuthState] lookup failed:", error.message);
    return null;
  }
  if (!data) return null;
  // Single-use: delete regardless of expiry outcome.
  await supabase.from("gsc_oauth_states").delete().eq("state_hash", stateHash);
  if (new Date(data.expires_at as string).getTime() < Date.now()) return null;
  return data.user_id as string;
}

export function toPublicStatus(row: any) {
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
    updated_at: row.updated_at,
  };
}
