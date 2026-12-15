import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createError, getRequestHeader, getRequestURL } from "nitro/h3";

/**
 * Shared server-side helpers for all account-linking integrations
 * (Google Analytics, Google Search Console, Meta/Facebook, Instagram,
 * Resend email). Everything here is server-only: OAuth tokens and API
 * keys never leave the server and are never sent to the browser.
 */

export const GA_PROVIDER = "google_analytics";
export const GSC_PROVIDER = "google_search_console";
export const META_PROVIDER = "meta_facebook";
export const INSTAGRAM_PROVIDER = "instagram";
export const EMAIL_PROVIDER = "email_provider";

export const GA_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const META_SCOPES = [
  "public_profile",
  "pages_show_list",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_manage_insights",
  "business_management",
  "ads_read",
].join(",");

export const META_GRAPH_VERSION = "v21.0";
export const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

// ---------------------------------------------------------------------------
// Supabase service client + user verification (Bearer header only)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Provider configuration (server env only — never exposed to the browser)
// ---------------------------------------------------------------------------

export function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Google sign-in is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables.",
    });
  }
  return { clientId, clientSecret };
}

export function getMetaConfig() {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Meta sign-in is not configured on the server. Set META_APP_ID and META_APP_SECRET environment variables.",
    });
  }
  return { appId, appSecret };
}

export function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Email sending is not configured on the server. Set RESEND_API_KEY environment variable.",
    });
  }
  return { apiKey };
}

// ---------------------------------------------------------------------------
// OAuth state nonces (single-use, hashed at rest, provider-bound)
// ---------------------------------------------------------------------------

function hashState(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

export async function createOAuthState(userId: string, provider: string): Promise<string> {
  const state = randomBytes(32).toString("base64url");
  const supabase = getServiceClient();
  const { error } = await supabase.from("oauth_states").insert({
    state_hash: hashState(state),
    user_id: userId,
    provider,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) {
    console.error("[createOAuthState] insert failed:", error.message);
    throw createError({
      statusCode: 500,
      statusMessage: "Could not start sign-in. Please try again.",
    });
  }
  return state;
}

export async function consumeOAuthState(
  state: string,
  provider: string
): Promise<string | null> {
  if (!state) return null;
  const supabase = getServiceClient();
  const stateHash = hashState(state);
  const { data, error } = await supabase
    .from("oauth_states")
    .select("user_id, provider, expires_at")
    .eq("state_hash", stateHash)
    .maybeSingle();
  if (error) {
    console.error("[consumeOAuthState] lookup failed:", error.message);
    return null;
  }
  if (!data) return null;
  // Single-use: delete regardless of outcome.
  await supabase.from("oauth_states").delete().eq("state_hash", stateHash);
  if (data.provider !== provider) return null;
  if (new Date(data.expires_at as string).getTime() < Date.now()) return null;
  return data.user_id as string;
}

// ---------------------------------------------------------------------------
// Integration rows
// ---------------------------------------------------------------------------

export async function getIntegrationRow(userId: string, provider: string) {
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("integrations")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return data;
}

export async function upsertIntegrationPending(userId: string, provider: string) {
  const supabase = getServiceClient();
  const { error } = await supabase.from("integrations").upsert(
    {
      user_id: userId,
      provider,
      status: "pending",
      last_error: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,provider" }
  );
  if (error) {
    console.error("[upsertIntegrationPending] failed:", error.message);
    throw createError({
      statusCode: 500,
      statusMessage: "Could not start sign-in. Please try again.",
    });
  }
}

export async function setIntegrationError(userId: string, provider: string, message: string) {
  const supabase = getServiceClient();
  await supabase
    .from("integrations")
    .update({ status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", provider);
}

/** Public-safe view of an integration row — never includes tokens or keys. */
export function toPublicStatus(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    provider: row.provider,
    status: row.status,
    connected_at: row.connected_at,
    property_id: row.property_id ?? null,
    property_name: row.property_name ?? null,
    account_id: row.account_id ?? null,
    account_name: row.account_name ?? null,
    google_email: row.google_email ?? null,
    last_error: row.last_error ?? null,
    updated_at: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Google OAuth (shared by Analytics + Search Console)
// ---------------------------------------------------------------------------

export async function exchangeGoogleCode(code: string, redirectUri: string) {
  const { clientId, clientSecret } = getGoogleConfig();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokens: any = await res.json().catch(() => ({}));
  if (!res.ok || !tokens.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: tokens.error_description || tokens.error || `Google token exchange failed (${res.status})`,
    });
  }
  return tokens;
}

async function refreshGoogleAccessToken(refreshToken: string) {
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
  return data;
}

/** Valid Google access token for a provider row, refreshing when needed. */
export async function getValidGoogleToken(userId: string, provider: string): Promise<string> {
  const row = await getIntegrationRow(userId, provider);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: "Google account is not connected" });
  }
  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  if (row.access_token && expiresAt - Date.now() > 60_000) {
    return row.access_token;
  }
  if (!row.refresh_token) {
    await setIntegrationError(userId, provider, "Access token expired and no refresh token is available. Please reconnect.");
    throw createError({
      statusCode: 401,
      statusMessage: "Google connection expired. Please reconnect.",
    });
  }
  try {
    const data = await refreshGoogleAccessToken(row.refresh_token);
    const newExpiry = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
    const supabase = getServiceClient();
    await supabase
      .from("integrations")
      .update({ access_token: data.access_token, token_expires_at: newExpiry, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("provider", provider);
    return data.access_token;
  } catch (err: any) {
    await setIntegrationError(userId, provider, err?.statusMessage || err?.message || "Token refresh failed");
    throw err;
  }
}

export async function googleApiFetch(userId: string, provider: string, url: string, init?: RequestInit) {
  const accessToken = await getValidGoogleToken(userId, provider);
  const res = await fetch(url, {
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
      await setIntegrationError(userId, provider, message);
    }
    throw createError({
      statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
      statusMessage: message,
    });
  }
  return data;
}

export async function fetchGoogleEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const profile: any = await res.json();
    return profile.email || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Meta Graph API (Facebook Pages + Instagram business accounts)
// ---------------------------------------------------------------------------

export async function exchangeMetaCode(code: string, redirectUri: string) {
  const { appId, appSecret } = getMetaConfig();
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const res = await fetch(`${META_GRAPH_BASE}/oauth/access_token?${params.toString()}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Meta token exchange failed (${res.status})`,
    });
  }
  return data.access_token as string;
}

/** Exchange a short-lived Meta token for a long-lived (~60 day) one. */
export async function getLongLivedMetaToken(shortLivedToken: string): Promise<string> {
  const { appId, appSecret } = getMetaConfig();
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortLivedToken,
  });
  const res = await fetch(`${META_GRAPH_BASE}/oauth/access_token?${params.toString()}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Meta long-lived token exchange failed (${res.status})`,
    });
  }
  return data.access_token as string;
}

export async function metaGraphFetch(path: string, accessToken: string) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${META_GRAPH_BASE}${path}${sep}access_token=${encodeURIComponent(accessToken)}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Meta API error (${res.status})`,
    });
  }
  return data;
}

/**
 * Resolve the user's Facebook Pages and linked Instagram business accounts.
 * Returns pages with their page access tokens and (when linked) the
 * Instagram business account id/username for each page.
 */
export async function fetchMetaPages(userAccessToken: string) {
  const me = await metaGraphFetch("/me?fields=id,name,email", userAccessToken);
  const pagesRes = await metaGraphFetch(
    "/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name}",
    userAccessToken
  );
  const pages = (pagesRes.data || []).map((p: any) => ({
    id: p.id,
    name: p.name || "",
    accessToken: p.access_token || "",
    instagram: p.instagram_business_account
      ? {
          id: p.instagram_business_account.id,
          username: p.instagram_business_account.username || "",
          name: p.instagram_business_account.name || "",
        }
      : null,
  }));
  return { userId: me.id, userName: me.name || "", email: me.email || null, pages };
}

// ---------------------------------------------------------------------------
// Resend (free email provider — verify a user-supplied API key server-side)
// ---------------------------------------------------------------------------

export async function verifyResendKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (res.ok) return { ok: true, message: "Resend API key verified." };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: "Resend rejected this API key. Check that it is a valid sending key." };
    }
    return { ok: false, message: `Resend verification failed (HTTP ${res.status}).` };
  } catch {
    return { ok: false, message: "Could not reach Resend to verify the key. Please try again." };
  }
}

// ---------------------------------------------------------------------------
// API-key encryption at rest (AES-256-GCM, key from INTEGRATION_ENCRYPTION_KEY)
// ---------------------------------------------------------------------------

function getEncryptionKey(): Buffer {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY || "";
  if (!raw) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Email linking is not configured on the server. Set INTEGRATION_ENCRYPTION_KEY (32-byte hex) environment variable.",
    });
  }
  const key = Buffer.from(raw, "hex");
  if (key.length !== 32) {
    throw createError({
      statusCode: 503,
      statusMessage: "INTEGRATION_ENCRYPTION_KEY must be 32 bytes encoded as hex (64 characters).",
    });
  }
  return key;
}

export function encryptApiKey(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptApiKey(stored: string): string {
  const key = getEncryptionKey();
  const [ivHex, tagHex, dataHex] = stored.split(":");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
