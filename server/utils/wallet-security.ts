import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { createError, deleteCookie, getCookie, getRequestHeader, getRequestURL, setCookie } from "nitro/h3";
import { getServiceClient, verifyUser } from "./gsc";
import { getSupabasePublishableKey } from "./integrations";

const scryptAsync = promisify(scrypt);
const PIN_COOKIE = "wallet_unlock";

function dbBytes(value: Uint8Array) {
  return `\\x${Buffer.from(value).toString("hex")}`;
}

function fromDbBytes(value: string) {
  return Buffer.from(value.startsWith("\\x") ? value.slice(2) : value, "hex");
}

export async function hashWalletPin(pin: string, salt = randomBytes(16)) {
  const key = await scryptAsync(pin, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt: Buffer.from(salt), hash: Buffer.from(key as Buffer) };
}

export async function getWalletIdentity(event: any, allowAdmin = false) {
  const userId = await verifyUser(event);
  const db = getServiceClient();
  const [{ data: userResult, error: userError }, admin] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.rpc("wallet_is_verified_admin", { p_user_id: userId }),
  ]);
  if (userError || admin.error) throw createError({ statusCode: 503, statusMessage: "Affiliate eligibility could not be verified." });
  const email = userResult.user?.email?.trim().toLowerCase();
  const verifiedEmail = Boolean(email && userResult.user?.email_confirmed_at);
  const [code, application] = verifiedEmail ? await Promise.all([
    db.from("referral_codes").select("code").eq("owner_id", userId).eq("owner_email", email).eq("active", true).maybeSingle(),
    db.from("affiliate_applications").select("status").eq("user_id", userId).order("applied_at", { ascending: false }).limit(1).maybeSingle(),
  ]) : [{ data: null, error: null }, { data: null, error: null }];
  if (code.error || application.error) throw createError({ statusCode: 503, statusMessage: "Affiliate eligibility could not be verified." });
  const isAffiliate = Boolean(code.data?.code && application.data?.status === "approved");
  const isAdmin = admin.data === true;
  if (!isAffiliate && !(allowAdmin && isAdmin)) throw createError({ statusCode: 403, statusMessage: "Affiliate Wallet access is limited to administrator-approved affiliates." });
  return { userId, db, isAffiliate, isAdmin };
}

export async function requireWalletUnlock(event: any, userId: string, db = getServiceClient()) {
  const token = getCookie(event, PIN_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    throw createError({ statusCode: 423, statusMessage: "Unlock your wallet with your PIN first." });
  }
  const tokenHash = dbBytes(createHash("sha256").update(token).digest());
  const { data, error } = await db.rpc("wallet_unlock_session_check", { p_user_id: userId, p_token_hash: tokenHash });
  if (error || data !== true) {
    deleteCookie(event, PIN_COOKIE, { path: "/api/wallet" });
    throw createError({ statusCode: 423, statusMessage: "Your wallet session expired. Enter your PIN again." });
  }
  return token;
}

export async function verifyWalletPin(userId: string, pin: unknown, db = getServiceClient()) {
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
    throw createError({ statusCode: 400, statusMessage: "Enter a valid four-digit PIN." });
  }
  const { data: credential, error } = await db
    .from("wallet_pin_credentials")
    .select("salt,pin_hash,locked_until")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Wallet security is temporarily unavailable." });
  if (!credential) throw createError({ statusCode: 409, statusMessage: "Create a wallet PIN before continuing." });
  if (credential.locked_until && new Date(credential.locked_until).getTime() > Date.now()) {
    throw createError({ statusCode: 423, statusMessage: "Too many incorrect PIN attempts. Try again later." });
  }

  const { hash } = await hashWalletPin(pin, fromDbBytes(credential.salt));
  const expected = fromDbBytes(credential.pin_hash);
  const valid = hash.length === expected.length && timingSafeEqual(hash, expected);
  if (!valid) {
    await db.rpc("wallet_pin_failure", { p_user_id: userId });
    throw createError({ statusCode: 401, statusMessage: "Incorrect wallet PIN." });
  }
  const { data: unlocked, error: updateError } = await db.rpc("wallet_pin_success", { p_user_id: userId });
  if (updateError || unlocked !== true) throw createError({ statusCode: 423, statusMessage: "Too many incorrect PIN attempts. Try again later." });
  return credential.pin_hash as string;
}

export async function createWalletUnlock(event: any, userId: string, db = getServiceClient()) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = dbBytes(createHash("sha256").update(token).digest());
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { error } = await db.rpc("wallet_unlock_session_create", { p_user_id: userId, p_token_hash: tokenHash, p_expires_at: expiresAt });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not unlock the wallet." });
  const forwardedProtocol = (getRequestHeader(event, "x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
  const secure = getRequestURL(event).protocol === "https:" || forwardedProtocol === "https" || process.env.NODE_ENV === "production";
  setCookie(event, PIN_COOKIE, token, { httpOnly: true, secure, sameSite: secure ? "none" : "lax", path: "/api/wallet", maxAge: 600 });
}

export async function clearWalletUnlock(event: any, userId: string, db = getServiceClient()) {
  const token = getCookie(event, PIN_COOKIE);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await db.rpc("wallet_unlock_session_revoke", { p_user_id: userId, p_token_hash: dbBytes(createHash("sha256").update(token).digest()) });
  }
  deleteCookie(event, PIN_COOKIE, { path: "/api/wallet" });
}

export async function verifyAccountPassword(userId: string, password: unknown, captchaToken: unknown) {
  if (typeof password !== "string" || password.length < 1 || password.length > 256) {
    throw createError({ statusCode: 400, statusMessage: "Confirm your account password to reset the PIN." });
  }
  if (typeof captchaToken !== "string" || captchaToken.length < 1 || captchaToken.length > 4096) {
    throw createError({ statusCode: 400, statusMessage: "Please complete the security verification." });
  }
  const db = getServiceClient();
  const { data: userResult, error: userError } = await db.auth.admin.getUserById(userId);
  if (userError || !userResult.user?.email) throw createError({ statusCode: 401, statusMessage: "Could not verify your account." });
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NITRO_SUPABASE_URL;
  const key = getSupabasePublishableKey();
  if (!url || !key) throw createError({ statusCode: 503, statusMessage: "Account reauthentication is not configured." });
  const { createClient } = await import("@supabase/supabase-js");
  const authClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await authClient.auth.signInWithPassword({ email: userResult.user.email, password, options: { captchaToken } });
  if (error || data.user?.id !== userId) throw createError({ statusCode: 401, statusMessage: "Account password could not be verified." });
}

export async function consumeWalletRateLimit(userId: string, action: "withdrawal" | "recipient" | "referral_transfer", db = getServiceClient()) {
  const { data, error } = await db.rpc("wallet_consume_rate_limit", { p_user_id: userId, p_action: action });
  if (error) throw createError({ statusCode: 503, statusMessage: "Wallet protection is temporarily unavailable." });
  if (data !== true) throw createError({ statusCode: 429, statusMessage: "Too many wallet requests. Please wait before trying again." });
}

export async function requireVerifiedWalletAdmin(event: any) {
  const userId = await verifyUser(event);
  const db = getServiceClient();
  const { data, error } = await db.rpc("wallet_is_verified_admin", { p_user_id: userId });
  if (error || data !== true) throw createError({ statusCode: 403, statusMessage: "Verified administrator access required." });
  return { userId, db };
}

export function asKobo(amountNaira: unknown) {
  if (typeof amountNaira !== "number" || !Number.isFinite(amountNaira) || amountNaira <= 0 || amountNaira > 100_000_000) {
    throw createError({ statusCode: 400, statusMessage: "Enter a valid amount." });
  }
  return Math.round(amountNaira * 100);
}

export function walletReference(prefix: string) {
  return `${prefix}_${randomBytes(18).toString("hex")}`;
}
