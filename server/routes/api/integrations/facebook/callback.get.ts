import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  encryptSecret,
  exchangeFacebookCode,
  FACEBOOK_PROVIDER,
  fetchFacebookPages,
  getAppOrigin,
  getExpectedUsername,
  getIntegrationRow,
  getLongLivedFacebookToken,
  getServiceClient,
  hasServiceRoleKey,
  setIntegrationError,
  usernameMatches,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?facebook_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`Facebook sign in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from Facebook. Please try connecting again.");
  }

  const supabase = hasServiceRoleKey() ? getServiceClient() : null;
  const userId = await consumeOAuthState(query.state, FACEBOOK_PROVIDER, supabase || undefined);
  if (!userId) {
    return fail("Your Facebook sign in session expired. Please sign in and try again.");
  }

  const redirectUri = `${origin}/api/integrations/facebook/callback`;
  const db = supabase || getServiceClient();
  const nowIso = new Date().toISOString();

  try {
    const shortLived = await exchangeFacebookCode(query.code, redirectUri);
    const longLived = await getLongLivedFacebookToken(shortLived);
    const { userId: facebookUserId, userName, email, pages } = await fetchFacebookPages(longLived);

    // Username-first verification: if the user typed a Page name or
    // username before connecting, the verified profile must match it.
    const pendingRow = await getIntegrationRow(userId, FACEBOOK_PROVIDER, db).catch(() => null);
    const expectedUsername = getExpectedUsername(pendingRow);
    if (
      expectedUsername &&
      !usernameMatches(expectedUsername, [
        userName,
        email,
        ...pages.map((p) => p.name),
        ...pages.map((p) => p.id),
      ])
    ) {
      const message = `That Facebook account does not match the username "${expectedUsername}" you entered. Please sign in with the correct Facebook account and try again.`;
      await setIntegrationError(userId, FACEBOOK_PROVIDER, message, supabase || undefined);
      return fail(message);
    }

    const firstPage = pages[0] || null;
    const pageToken = firstPage?.accessToken || longLived;

    const { error: fbError } = await db.from("integrations").upsert(
      {
        user_id: userId,
        provider: FACEBOOK_PROVIDER,
        status: "connected",
        access_token: encryptSecret(pageToken),
        refresh_token: encryptSecret(longLived),
        token_expires_at: new Date(Date.now() + 55 * 24 * 60 * 60 * 1000).toISOString(),
        account_id: firstPage?.id || facebookUserId,
        account_name: firstPage?.name || userName || "Facebook account",
        google_email: email,
        connected_at: nowIso,
        last_error: null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,provider" }
    );
    if (fbError) throw new Error(fbError.message);
  } catch (err: any) {
    await setIntegrationError(userId, FACEBOOK_PROVIDER, err?.message || "Facebook connection failed", supabase || undefined);
    return fail(`Could not complete Facebook sign in: ${err?.message || "Connection failed"}`);
  }

  return sendRedirect(event, `${origin}/integrations?facebook_connected=1`, 302);
});
