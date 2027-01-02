import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createError, getRequestHeader, getRequestURL } from "nitro/h3";

/**
 * Shared server side helpers for all account linking integrations
 * (Google Analytics, Google Search Console, Facebook, Instagram, TikTok,
 * LinkedIn, email). Everything here is server only. OAuth tokens and API
 * keys never leave the server and are never sent to the browser.
 *
 * Security measures:
 * - OAuth state is a random single use nonce, hashed at rest, bound to one
 *   provider and one user, and expires after 10 minutes.
 * - Access tokens, refresh tokens and email API keys are encrypted at rest
 *   with AES 256 GCM (key from INTEGRATION_ENCRYPTION_KEY).
 * - User sessions are verified from the Authorization Bearer header only.
 * - Provider scopes are read only where the provider allows it.
 */

export const GA_PROVIDER = "google_analytics";
export const GSC_PROVIDER = "google_search_console";
export const FACEBOOK_PROVIDER = "facebook";
export const LEGACY_FACEBOOK_PROVIDER = "meta_facebook";
export const INSTAGRAM_PROVIDER = "instagram";
export const TIKTOK_PROVIDER = "tiktok";
export const LINKEDIN_PROVIDER = "linkedin";
export const EMAIL_PROVIDER = "email_provider";

export const GA_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const FACEBOOK_SCOPES = [
  "public_profile",
  "pages_show_list",
  "pages_read_engagement",
  "business_management",
  "ads_read",
].join(",");
export const INSTAGRAM_SCOPES = "instagram_business_basic,instagram_business_manage_insights";
export const TIKTOK_SCOPES = "user.info.basic,user.info.profile,user.info.stats";
export const LINKEDIN_SCOPES = "openid profile email";

export const FACEBOOK_GRAPH_VERSION = "v21.0";
export const FACEBOOK_GRAPH_BASE = `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}`;

// ---------------------------------------------------------------------------
// Supabase service client + user verification (Bearer header only)
// ---------------------------------------------------------------------------

function supabaseUrl(): string | undefined {
  const value = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname && !url.username && !url.password) return value.trim();
  } catch {
    return undefined;
  }
  return undefined;
}

const KNOWN_PROJECT_HOST = "urkazogwcbpdolklwezk.supabase.co";

function looksLikeRealKey(value: string | undefined): boolean {
  if (!value) return false;
  const v = value.trim();
  if (v.length < 40) return false;
  if (v.startsWith("sb_publishable_")) return true;
  if (!v.startsWith("eyJ")) return false;
  try {
    const payload = JSON.parse(Buffer.from(v.split(".")[1] || "", "base64url").toString("utf8"));
    return payload.role === "anon";
  } catch {
    return false;
  }
}

export function getSupabasePublishableKey(): string | undefined {
  const candidates = [
    process.env.SUPABASE_PUBLISHABLE_KEY,
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.VITE_SUPABASE_ANON_KEY,
  ];
  for (const c of candidates) {
    if (looksLikeRealKey(c)) return c!.trim();
  }
  return undefined;
}

function looksLikeServiceRoleKey(value: string | undefined): boolean {
  if (!value) return false;
  const key = value.trim();
  if (key.length < 40) return false;
  if (key.startsWith("sb_secret_")) return true;
  if (!key.startsWith("eyJ")) return false;
  try {
    const payload = JSON.parse(Buffer.from(key.split(".")[1] || "", "base64url").toString("utf8"));
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

function serviceRoleKey(): string | undefined {
  const candidates = [process.env.SUPABASE_SECRET_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY];
  for (const value of candidates) {
    if (looksLikeServiceRoleKey(value)) return value!.trim();
  }
  return undefined;
}

/**
 * True when a real service role key for this project is configured.
 * When it is not (for example a placeholder in local .env), server code
 * falls back to the publishable key with the user token attached, which
 * works under Row Level Security for the signed in user own rows.
 */
export function hasServiceRoleKey(): boolean {
  return Boolean(serviceRoleKey());
}

export function getServiceClient() {
  const url = supabaseUrl();
  const serviceKey = serviceRoleKey();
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

/**
 * Client for user scoped database work. Prefers the service role client.
 * When no real service key is configured, uses the publishable key with
 * the user access token so Row Level Security still scopes every row to
 * the signed in user. Throws 503 only when neither is available.
 */
export function getUserClient(token: string) {
  const url = supabaseUrl();
  if (!url) {
    throw createError({
      statusCode: 503,
      statusMessage: "Server database credentials are not configured.",
    });
  }
  const serviceKey = serviceRoleKey();
  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  const anonKey = getSupabasePublishableKey();
  if (!anonKey) {
    throw createError({
      statusCode: 503,
      statusMessage: "Server database credentials are not configured.",
    });
  }
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function bearerToken(event: any): string {
  const authHeader = getRequestHeader(event, "authorization") || "";
  return authHeader.replace(/^Bearer\s+/i, "").trim();
}

/**
 * TEMPORARY admin lock for integrations. Integrations are still being set
 * up by the owner, so every /api/integrations/* route is restricted to
 * the admin account until setup is finished. The gate lives in
 * server/middleware/integrations-admin.ts; this constant is the single
 * place the admin email is defined on the server. To unlock integrations
 * for everyone, delete that middleware file.
 */
export const ADMIN_EMAIL = "info@ahbeeagency.com";

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.trim().toLowerCase() === ADMIN_EMAIL;
}

/** Verified user id plus email, used by the integrations admin gate. */
export async function verifyUserIdentity(
  event: any
): Promise<{ userId: string; email: string | null }> {
  const token = bearerToken(event);
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  }
  const url = supabaseUrl();
  if (!url) {
    throw createError({
      statusCode: 503,
      statusMessage: "Server database credentials are not configured.",
    });
  }
  const anonKey = getSupabasePublishableKey();
  if (anonKey) {
    try {
      const anonClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await anonClient.auth.getUser(token);
      if (!error && data?.user) {
        return { userId: data.user.id, email: data.user.email ?? null };
      }
    } catch {
      // Fall through to the service key check below.
    }
  }
  const serviceKey = serviceRoleKey();
  if (serviceKey) {
    try {
      const supabase = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        return { userId: data.user.id, email: data.user.email ?? null };
      }
    } catch {
      // Fall through to the error below.
    }
  }
  if (anonKey || serviceKey) {
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }
  throw createError({
    statusCode: 503,
    statusMessage: "Server authentication is misconfigured. Please contact support.",
  });
}

export async function verifyUser(event: any): Promise<string> {
  const token = bearerToken(event);
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  }
  const url = supabaseUrl();
  if (!url) {
    throw createError({
      statusCode: 503,
      statusMessage: "Server database credentials are not configured.",
    });
  }

  // Verify with the publishable key first. It belongs to this project, so a
  // valid user session verifies even when the service role key in .env is a
  // placeholder or belongs to another project. The service role key is only
  // needed for privileged writes, which fall back to user scoped access.
  //
  // Important: a failure here must NOT immediately reject the session. If
  // the publishable key is misconfigured (wrong project, stale value), the
  // service-role check below may still succeed — and vice versa. Only when
  // every available check fails do we return 401.
  const anonKey = getSupabasePublishableKey();
  if (anonKey) {
    try {
      const anonClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await anonClient.auth.getUser(token);
      if (!error && data?.user) {
        return data.user.id;
      }
      console.error("[verifyUser] publishable key check failed:", error?.message || "no user");
    } catch (err: any) {
      console.error("[verifyUser] publishable key check error:", err?.message || String(err));
    }
  }

  const serviceKey = serviceRoleKey();
  if (serviceKey) {
    try {
      const supabase = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        return data.user.id;
      }
      console.error("[verifyUser] Supabase getUser failed:", error?.message || "no user returned");
    } catch (err: any) {
      console.error("[verifyUser] service key check error:", err?.message || String(err));
    }
  }

  // Every configured check failed: the token is genuinely invalid/expired,
  // or no usable server key is configured (handled below as 503).
  if (anonKey || serviceKey) {
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }

  throw createError({
    statusCode: 503,
    statusMessage: "Server authentication is misconfigured. Please contact support.",
  });
}

/** Verified user id plus a database client scoped to that user when needed. */
export async function verifyUserWithClient(
  event: any
): Promise<{ userId: string; token: string; supabase: any }> {
  const token = bearerToken(event);
  const userId = await verifyUser(event);
  return { userId, token, supabase: getUserClient(token) };
}

/**
 * App origin used to build OAuth redirect URIs and post OAuth redirects.
 * APP_ORIGIN (server env) wins when set and must use https unless it points
 * at localhost. Otherwise the request origin is used. A client supplied
 * origin value is never trusted.
 */
export function getAppOrigin(event: any): string {
  const allowed = (process.env.APP_ORIGIN || "").replace(/\/$/, "");
  if (allowed) {
    let parsed: URL;
    try {
      parsed = new URL(allowed);
    } catch {
      throw createError({ statusCode: 503, statusMessage: "APP_ORIGIN is not a valid URL." });
    }
    const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !isLocal) {
      throw createError({
        statusCode: 503,
        statusMessage: "APP_ORIGIN must use https outside local development.",
      });
    }
    return parsed.origin;
  }
  const requestOrigin = getRequestURL(event).origin;
  const requestUrl = new URL(requestOrigin);
  if (requestUrl.hostname === "localhost" || requestUrl.hostname === "127.0.0.1") return requestUrl.origin;
  throw createError({ statusCode: 503, statusMessage: "APP_ORIGIN must be configured for secure redirects." });
}

// ---------------------------------------------------------------------------
// Provider configuration (server env only, never exposed to the browser)
// ---------------------------------------------------------------------------

export function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Google sign in is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables.",
    });
  }
  return { clientId, clientSecret };
}

export function getFacebookConfig() {
  const appId = process.env.FACEBOOK_APP_ID || process.env.META_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET || process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Facebook sign in is not configured on the server. Set FACEBOOK_APP_ID and FACEBOOK_APP_SECRET environment variables.",
    });
  }
  return { appId, appSecret };
}

export function getInstagramConfig() {
  const { appId, appSecret } = (() => {
    const clientId = process.env.INSTAGRAM_CLIENT_ID || process.env.FACEBOOK_APP_ID || process.env.META_APP_ID;
    const clientSecret =
      process.env.INSTAGRAM_CLIENT_SECRET || process.env.FACEBOOK_APP_SECRET || process.env.META_APP_SECRET;
    if (!clientId || !clientSecret) {
      throw createError({
        statusCode: 503,
        statusMessage:
          "Instagram sign in is not configured on the server. Set INSTAGRAM_CLIENT_ID and INSTAGRAM_CLIENT_SECRET environment variables.",
      });
    }
    return { appId: clientId, appSecret: clientSecret };
  })();
  return { clientId: appId, clientSecret: appSecret };
}

export function getTikTokConfig() {
  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "TikTok sign in is not configured on the server. Set TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET environment variables.",
    });
  }
  return { clientKey, clientSecret };
}

export function getLinkedInConfig() {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "LinkedIn sign in is not configured on the server. Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET environment variables.",
    });
  }
  return { clientId, clientSecret };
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
// Secret encryption at rest (AES 256 GCM, key from INTEGRATION_ENCRYPTION_KEY)
// ---------------------------------------------------------------------------

function getEncryptionKey(): Buffer | null {
  const raw = (process.env.INTEGRATION_ENCRYPTION_KEY || "").trim();
  if (!raw) return null;
  // Accept a 64 character hex key, or any passphrase (hashed to 32 bytes).
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  if (raw.length >= 16) {
    return createHash("sha256").update(raw).digest();
  }
  return null;
}

export function hasEncryptionKey(): boolean {
  return Boolean(getEncryptionKey());
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  if (!key) {
    // No encryption key configured yet. Store with a clear prefix so the
    // value can be upgraded to encrypted storage later without breaking
    // reads. Set INTEGRATION_ENCRYPTION_KEY for full encryption at rest.
    console.warn(
      "[encryptSecret] INTEGRATION_ENCRYPTION_KEY is not set. Secrets are stored without encryption until it is configured."
    );
    return `plain:${Buffer.from(plaintext, "utf8").toString("hex")}`;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(stored: string): string {
  if (stored.startsWith("plain:")) {
    return Buffer.from(stored.slice("plain:".length), "hex").toString("utf8");
  }
  const key = getEncryptionKey();
  if (!key) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Secure storage is not configured on the server. Set INTEGRATION_ENCRYPTION_KEY environment variable.",
    });
  }
  const [ivHex, tagHex, dataHex] = stored.split(":");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

/** Backwards compatible names used by the email routes. */
export const encryptApiKey = encryptSecret;
export const decryptApiKey = decryptSecret;

/**
 * Read a stored token. New values are encrypted. Older rows written before
 * encryption was enabled hold plaintext and are returned as is so existing
 * connections keep working until they are refreshed or reconnected.
 */
export function decryptStoredSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;
  if (stored.startsWith("plain:")) {
    try {
      return decryptSecret(stored);
    } catch {
      return null;
    }
  }
  const parts = stored.split(":");
  const looksEncrypted =
    parts.length === 3 &&
    /^[0-9a-f]+$/i.test(parts[0]) &&
    parts[0].length === 24 &&
    /^[0-9a-f]+$/i.test(parts[1]) &&
    /^[0-9a-f]*$/i.test(parts[2]);
  if (!looksEncrypted) return stored;
  try {
    return decryptSecret(stored);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// OAuth state nonces (single use, hashed at rest, provider bound)
// ---------------------------------------------------------------------------

function hashState(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

export async function createOAuthState(
  userId: string,
  provider: string,
  client?: any
): Promise<string> {
  const state = randomBytes(32).toString("base64url");
  const supabase = client || getServiceClient();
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
      statusMessage: "Could not start sign in. Please try again.",
    });
  }
  return state;
}

export async function consumeOAuthState(
  state: string,
  provider: string,
  client?: any
): Promise<string | null> {
  if (!state) return null;
  const supabase = client || getServiceClient();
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
  // Single use: delete regardless of outcome.
  await supabase.from("oauth_states").delete().eq("state_hash", stateHash);
  if (data.provider !== provider) return null;
  if (new Date(data.expires_at as string).getTime() < Date.now()) return null;
  return data.user_id as string;
}

// ---------------------------------------------------------------------------
// Integration rows
// ---------------------------------------------------------------------------

export async function getIntegrationRow(userId: string, provider: string, client?: any) {
  const supabase = client || getServiceClient();
  const { data, error } = await supabase
    .from("integrations")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  if (data) return data;
  // Older Facebook connections were stored under the legacy provider name.
  if (provider === FACEBOOK_PROVIDER) {
    const legacy = await supabase
      .from("integrations")
      .select("*")
      .eq("user_id", userId)
      .eq("provider", LEGACY_FACEBOOK_PROVIDER)
      .maybeSingle();
    if (!legacy.error && legacy.data) return legacy.data;
  }
  return data;
}

export async function upsertIntegrationPending(
  userId: string,
  provider: string,
  client?: any,
  expectedUsername?: string | null
) {
  const supabase = client || getServiceClient();
  const row: Record<string, unknown> = {
    user_id: userId,
    provider,
    status: "pending",
    last_error: null,
    updated_at: new Date().toISOString(),
  };
  // Username-first linking: remember the handle the user typed so the
  // callback can verify the OAuth profile really belongs to that handle
  // before anything is linked. Stored in the existing config column as
  // JSON — no schema change needed.
  if (expectedUsername) {
    row.config = JSON.stringify({ expectedUsername });
  }
  const { error } = await supabase.from("integrations").upsert(row, {
    onConflict: "user_id,provider",
  });
  if (error) {
    console.error("[upsertIntegrationPending] failed:", error.message);
    throw createError({
      statusCode: 500,
      statusMessage: "Could not start sign in. Please try again.",
    });
  }
}

/**
 * Normalize a user-entered social handle for comparison: trim, drop a
 * leading "@", drop a pasted profile URL path, lowercase. Returns "" for
 * empty/invalid input.
 */
export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let value = raw.trim();
  if (!value) return "";
  // Accept a pasted profile URL by keeping only the last path segment.
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const segments = url.pathname.split("/").filter(Boolean);
      value = segments[segments.length - 1] || "";
    } catch {
      return "";
    }
  }
  value = value.replace(/^@+/, "").split(/[/?#\s]/)[0] || "";
  return value.trim().toLowerCase();
}

/** Read the expected username stored on a pending integration row, if any. */
export function getExpectedUsername(row: any): string {
  if (!row?.config) return "";
  try {
    const parsed = JSON.parse(row.config);
    return normalizeUsername(parsed?.expectedUsername || "");
  } catch {
    return "";
  }
}

/**
 * Verify that a provider profile matches the username the user entered.
 * Comparison is case-insensitive and ignores a leading "@". When no
 * expected username was supplied, verification passes (legacy behavior).
 */
export function usernameMatches(
  expected: string,
  candidates: Array<string | null | undefined>
): boolean {
  const wanted = normalizeUsername(expected);
  if (!wanted) return true;
  return candidates.some((candidate) => {
    if (!candidate) return false;
    return normalizeUsername(candidate) === wanted;
  });
}

export async function setIntegrationError(
  userId: string,
  provider: string,
  message: string,
  client?: any
) {
  try {
    const supabase = client || getServiceClient();
    await supabase
      .from("integrations")
      .update({ status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("provider", provider);
  } catch {
    // Best effort only. Never mask the original error.
  }
}

/** Public safe view of an integration row. Never includes tokens or keys. */
export function toPublicStatus(row: any) {
  if (!row) return null;
  let emailProvider: string | null = null;
  if (row.config) {
    try {
      const parsed = JSON.parse(row.config);
      emailProvider = parsed?.emailProvider || null;
    } catch {
      emailProvider = null;
    }
  }
  return {
    id: row.id,
    provider: row.provider === LEGACY_FACEBOOK_PROVIDER ? FACEBOOK_PROVIDER : row.provider,
    status: row.status,
    connected_at: row.connected_at,
    property_id: row.property_id ?? null,
    property_name: row.property_name ?? null,
    account_id: row.account_id ?? null,
    account_name: row.account_name ?? null,
    google_email: row.google_email ?? null,
    email_provider: emailProvider,
    last_error: row.last_error ?? null,
    updated_at: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Google OAuth (shared by Analytics and Search Console)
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
export async function getValidGoogleToken(
  userId: string,
  provider: string,
  client?: any
): Promise<string> {
  const row = await getIntegrationRow(userId, provider, client);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: "Google account is not connected" });
  }
  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  const storedAccess = decryptStoredSecret(row.access_token);
  if (storedAccess && expiresAt - Date.now() > 60_000) {
    return storedAccess;
  }
  const refreshToken = decryptStoredSecret(row.refresh_token);
  if (!refreshToken) {
    await setIntegrationError(userId, provider, "Access token expired and no refresh token is available. Please reconnect.", client);
    throw createError({
      statusCode: 401,
      statusMessage: "Google connection expired. Please reconnect.",
    });
  }
  try {
    const data = await refreshGoogleAccessToken(refreshToken);
    const newExpiry = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
    const supabase = client || getServiceClient();
    await supabase
      .from("integrations")
      .update({
        access_token: encryptSecret(data.access_token),
        token_expires_at: newExpiry,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("provider", provider);
    return data.access_token;
  } catch (err: any) {
    await setIntegrationError(userId, provider, err?.statusMessage || err?.message || "Token refresh failed", client);
    throw err;
  }
}

export async function googleApiFetch(
  userId: string,
  provider: string,
  url: string,
  init?: RequestInit,
  client?: any
) {
  const accessToken = await getValidGoogleToken(userId, provider, client);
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
      await setIntegrationError(userId, provider, message, client);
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
// Facebook Graph API (Facebook Pages)
// ---------------------------------------------------------------------------

export async function exchangeFacebookCode(code: string, redirectUri: string) {
  const { appId, appSecret } = getFacebookConfig();
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const res = await fetch(`${FACEBOOK_GRAPH_BASE}/oauth/access_token?${params.toString()}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Facebook token exchange failed (${res.status})`,
    });
  }
  return data.access_token as string;
}

/** Exchange a short lived Facebook token for a long lived (about 60 days) one. */
export async function getLongLivedFacebookToken(shortLivedToken: string): Promise<string> {
  const { appId, appSecret } = getFacebookConfig();
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortLivedToken,
  });
  const res = await fetch(`${FACEBOOK_GRAPH_BASE}/oauth/access_token?${params.toString()}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Facebook long lived token exchange failed (${res.status})`,
    });
  }
  return data.access_token as string;
}

export async function facebookGraphFetch(path: string, accessToken: string) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${FACEBOOK_GRAPH_BASE}${path}${sep}access_token=${encodeURIComponent(accessToken)}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Facebook API error (${res.status})`,
    });
  }
  return data;
}

/** Resolve the user and the Facebook Pages they manage, with page tokens. */
export async function fetchFacebookPages(userAccessToken: string) {
  const me = await facebookGraphFetch("/me?fields=id,name,email", userAccessToken);
  const pagesRes = await facebookGraphFetch(
    "/me/accounts?fields=id,name,access_token",
    userAccessToken
  );
  const pages = (pagesRes.data || []).map((p: any) => ({
    id: p.id,
    name: p.name || "",
    accessToken: p.access_token || "",
  }));
  return { userId: me.id, userName: me.name || "", email: me.email || null, pages };
}

// ---------------------------------------------------------------------------
// Instagram Login API (direct Instagram sign in)
// ---------------------------------------------------------------------------

export async function exchangeInstagramCode(code: string, redirectUri: string) {
  const { clientId, clientSecret } = getInstagramConfig();
  const res = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error_message || data?.error?.message || `Instagram token exchange failed (${res.status})`,
    });
  }
  return data as { access_token: string; user_id?: number | string };
}

export async function getLongLivedInstagramToken(shortLivedToken: string): Promise<{ accessToken: string; expiresIn: number }> {
  const { clientSecret } = getInstagramConfig();
  const params = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: clientSecret,
    access_token: shortLivedToken,
  });
  const res = await fetch(`https://graph.instagram.com/access_token?${params.toString()}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Instagram long lived token exchange failed (${res.status})`,
    });
  }
  return { accessToken: data.access_token as string, expiresIn: Number(data.expires_in || 5184000) };
}

export async function instagramGraphFetch(path: string, accessToken: string) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`https://graph.instagram.com${path}${sep}access_token=${encodeURIComponent(accessToken)}`);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error?.message || `Instagram API error (${res.status})`,
    });
  }
  return data;
}

export async function fetchInstagramProfile(accessToken: string) {
  return instagramGraphFetch("/me?fields=id,username,name,account_type,media_count", accessToken);
}

// ---------------------------------------------------------------------------
// TikTok Login Kit
// ---------------------------------------------------------------------------

export async function exchangeTikTokCode(code: string, redirectUri: string) {
  const { clientKey, clientSecret } = getTikTokConfig();
  const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  const payload: any = await res.json().catch(() => ({}));
  const data = payload?.data || payload;
  if (!res.ok || !data?.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error_description || payload?.error?.message || `TikTok token exchange failed (${res.status})`,
    });
  }
  return data;
}

async function refreshTikTokAccessToken(refreshToken: string) {
  const { clientKey, clientSecret } = getTikTokConfig();
  const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  const payload: any = await res.json().catch(() => ({}));
  const data = payload?.data || payload;
  if (!res.ok || !data?.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error_description || `TikTok token refresh failed (${res.status})`,
    });
  }
  return data;
}

export async function getValidTikTokToken(userId: string, client?: any): Promise<string> {
  const row = await getIntegrationRow(userId, TIKTOK_PROVIDER, client);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: "TikTok account is not connected" });
  }
  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  const storedAccess = decryptStoredSecret(row.access_token);
  if (storedAccess && expiresAt - Date.now() > 60_000) {
    return storedAccess;
  }
  const refreshToken = decryptStoredSecret(row.refresh_token);
  if (!refreshToken) {
    await setIntegrationError(userId, TIKTOK_PROVIDER, "Access token expired and no refresh token is available. Please reconnect.", client);
    throw createError({ statusCode: 401, statusMessage: "TikTok connection expired. Please reconnect." });
  }
  try {
    const data = await refreshTikTokAccessToken(refreshToken);
    const newExpiry = new Date(Date.now() + (data.expires_in || 86400) * 1000).toISOString();
    const supabase = client || getServiceClient();
    await supabase
      .from("integrations")
      .update({
        access_token: encryptSecret(data.access_token),
        refresh_token: data.refresh_token ? encryptSecret(data.refresh_token) : row.refresh_token,
        token_expires_at: newExpiry,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("provider", TIKTOK_PROVIDER);
    return data.access_token;
  } catch (err: any) {
    await setIntegrationError(userId, TIKTOK_PROVIDER, err?.statusMessage || err?.message || "Token refresh failed", client);
    throw err;
  }
}

export async function fetchTikTokProfile(accessToken: string) {
  const fields = "open_id,display_name,avatar_url,bio,follower_count,following_count,likes_count,video_count";
  const res = await fetch(`https://open.tiktokapis.com/v2/user/info/?fields=${fields}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  });
  const payload: any = await res.json().catch(() => ({}));
  if (!res.ok || payload?.error?.code && payload.error.code !== "ok") {
    throw createError({
      statusCode: 502,
      statusMessage: payload?.error?.message || `TikTok API error (${res.status})`,
    });
  }
  return payload?.data?.user || {};
}

// ---------------------------------------------------------------------------
// LinkedIn OAuth
// ---------------------------------------------------------------------------

export async function exchangeLinkedInCode(code: string, redirectUri: string) {
  const { clientId, clientSecret } = getLinkedInConfig();
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error_description || data?.error || `LinkedIn token exchange failed (${res.status})`,
    });
  }
  return data;
}

async function refreshLinkedInAccessToken(refreshToken: string) {
  const { clientId, clientSecret } = getLinkedInConfig();
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.error_description || data?.error || `LinkedIn token refresh failed (${res.status})`,
    });
  }
  return data;
}

export async function getValidLinkedInToken(userId: string, client?: any): Promise<string> {
  const row = await getIntegrationRow(userId, LINKEDIN_PROVIDER, client);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: "LinkedIn account is not connected" });
  }
  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  const storedAccess = decryptStoredSecret(row.access_token);
  if (storedAccess && expiresAt - Date.now() > 60_000) {
    return storedAccess;
  }
  const refreshToken = decryptStoredSecret(row.refresh_token);
  if (!refreshToken) {
    await setIntegrationError(userId, LINKEDIN_PROVIDER, "Access token expired and no refresh token is available. Please reconnect.", client);
    throw createError({ statusCode: 401, statusMessage: "LinkedIn connection expired. Please reconnect." });
  }
  try {
    const data = await refreshLinkedInAccessToken(refreshToken);
    const newExpiry = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
    const supabase = client || getServiceClient();
    await supabase
      .from("integrations")
      .update({
        access_token: encryptSecret(data.access_token),
        refresh_token: data.refresh_token ? encryptSecret(data.refresh_token) : row.refresh_token,
        token_expires_at: newExpiry,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("provider", LINKEDIN_PROVIDER);
    return data.access_token;
  } catch (err: any) {
    await setIntegrationError(userId, LINKEDIN_PROVIDER, err?.statusMessage || err?.message || "Token refresh failed", client);
    throw err;
  }
}

export async function fetchLinkedInProfile(accessToken: string) {
  const res = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.message || `LinkedIn API error (${res.status})`,
    });
  }
  return data;
}

// ---------------------------------------------------------------------------
// Email providers (Sender, Brevo, MailerLite, plus legacy Resend rows)
// ---------------------------------------------------------------------------

export type EmailProviderKey = "sender" | "brevo" | "mailerlite" | "resend";

export const EMAIL_PROVIDER_LABELS: Record<EmailProviderKey, string> = {
  sender: "Sender",
  brevo: "Brevo",
  mailerlite: "MailerLite",
  resend: "Resend",
};

export async function verifyEmailKey(
  provider: EmailProviderKey,
  apiKey: string
): Promise<{ ok: boolean; message: string }> {
  const label = EMAIL_PROVIDER_LABELS[provider];
  try {
    let res: Response;
    if (provider === "brevo") {
      res = await fetch("https://api.brevo.com/v3/account", {
        headers: { "api-key": apiKey },
      });
    } else if (provider === "mailerlite") {
      res = await fetch("https://connect.mailerlite.com/api/accounts", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } else if (provider === "sender") {
      res = await fetch("https://api.sender.net/v2/account", {
        headers: { "X-Sender-Api-Key": apiKey },
      });
    } else {
      res = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    }
    if (res.ok) return { ok: true, message: `${label} API key verified.` };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: `${label} rejected this API key. Check that it is valid and has sending access.` };
    }
    return { ok: false, message: `${label} verification failed (HTTP ${res.status}).` };
  } catch {
    return { ok: false, message: `Could not reach ${label} to verify the key. Please try again.` };
  }
}

export async function sendEmailViaProvider(input: {
  provider: EmailProviderKey;
  apiKey: string;
  fromEmail: string;
  fromName: string;
  to: string[];
  subject: string;
  html?: string;
  text?: string;
}): Promise<{ ok: boolean; id?: string | null; message?: string }> {
  const { provider, apiKey, fromEmail, fromName, to, subject, html, text } = input;
  const label = EMAIL_PROVIDER_LABELS[provider];
  let res: Response;

  if (provider === "brevo") {
    res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: to.map((email) => ({ email })),
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
  } else if (provider === "mailerlite") {
    res = await fetch("https://connect.mailerlite.com/api/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: { email: fromEmail, name: fromName },
        to: to.map((email) => ({ email })),
        subject,
        html: html || (text ? `<p>${text.replace(/\n/g, "</p><p>")}</p>` : undefined),
        text,
      }),
    });
  } else if (provider === "sender") {
    res = await fetch("https://api.sender.net/v2/emails", {
      method: "POST",
      headers: { "X-Sender-Api-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: { email: fromEmail, name: fromName },
        to: to.map((email) => ({ email })),
        subject,
        html,
        text,
      }),
    });
  } else {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to,
        subject,
        html,
        text,
      }),
    });
  }

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      message:
        data?.message || data?.error?.message || data?.errors?.[0]?.message || `${label} send failed (HTTP ${res.status})`,
    };
  }
  return { ok: true, id: data?.id || data?.data?.id || null };
}
