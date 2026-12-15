import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  encryptSecret,
  exchangeTikTokCode,
  fetchTikTokProfile,
  getAppOrigin,
  getExpectedUsername,
  getIntegrationRow,
  getServiceClient,
  hasServiceRoleKey,
  setIntegrationError,
  TIKTOK_PROVIDER,
  usernameMatches,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?tiktok_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`TikTok sign in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from TikTok. Please try connecting again.");
  }

  const supabase = hasServiceRoleKey() ? getServiceClient() : null;
  const userId = await consumeOAuthState(query.state, TIKTOK_PROVIDER, supabase || undefined);
  if (!userId) {
    return fail("Your TikTok sign in session expired. Please sign in and try again.");
  }

  const redirectUri = `${origin}/api/integrations/tiktok/callback`;
  const db = supabase || getServiceClient();
  const nowIso = new Date().toISOString();

  try {
    const tokens = await exchangeTikTokCode(query.code, redirectUri);
    const profile = await fetchTikTokProfile(tokens.access_token).catch(() => ({}));

    // Username-first verification: the verified TikTok handle must match
    // the username the user entered before connecting.
    const pendingRow = await getIntegrationRow(userId, TIKTOK_PROVIDER, db).catch(() => null);
    const expectedUsername = getExpectedUsername(pendingRow);
    if (
      expectedUsername &&
      !usernameMatches(expectedUsername, [
        profile.unique_id,
        profile.display_name,
        profile.open_id,
      ])
    ) {
      const message = `That TikTok account does not match the username "@${expectedUsername}" you entered. Please sign in with the correct TikTok account and try again.`;
      await setIntegrationError(userId, TIKTOK_PROVIDER, message, supabase || undefined);
      return fail(message);
    }

    const { error: ttError } = await db.from("integrations").upsert(
      {
        user_id: userId,
        provider: TIKTOK_PROVIDER,
        status: "connected",
        access_token: encryptSecret(tokens.access_token),
        refresh_token: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
        token_expires_at: new Date(Date.now() + (tokens.expires_in || 86400) * 1000).toISOString(),
        account_id: profile.open_id || tokens.open_id || null,
        account_name: profile.display_name || "TikTok account",
        connected_at: nowIso,
        last_error: null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,provider" }
    );
    if (ttError) throw new Error(ttError.message);
  } catch (err: any) {
    await setIntegrationError(userId, TIKTOK_PROVIDER, err?.message || "TikTok connection failed", supabase || undefined);
    return fail(`Could not complete TikTok sign in: ${err?.message || "Connection failed"}`);
  }

  return sendRedirect(event, `${origin}/integrations?tiktok_connected=1`, 302);
});
