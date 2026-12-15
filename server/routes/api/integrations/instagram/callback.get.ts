import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  encryptSecret,
  exchangeInstagramCode,
  fetchInstagramProfile,
  getAppOrigin,
  getExpectedUsername,
  getIntegrationRow,
  getLongLivedInstagramToken,
  getServiceClient,
  hasServiceRoleKey,
  INSTAGRAM_PROVIDER,
  setIntegrationError,
  usernameMatches,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string; error_reason?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?instagram_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`Instagram sign in was cancelled or failed (${query.error_reason || query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from Instagram. Please try connecting again.");
  }

  const supabase = hasServiceRoleKey() ? getServiceClient() : null;
  const userId = await consumeOAuthState(query.state, INSTAGRAM_PROVIDER, supabase || undefined);
  if (!userId) {
    return fail("Your Instagram sign in session expired. Please sign in and try again.");
  }

  const redirectUri = `${origin}/api/integrations/instagram/callback`;
  const db = supabase || getServiceClient();
  const nowIso = new Date().toISOString();

  try {
    const exchanged = await exchangeInstagramCode(query.code, redirectUri);
    const longLived = await getLongLivedInstagramToken(exchanged.access_token);
    const profile = await fetchInstagramProfile(longLived.accessToken).catch(() => null);

    const accountId = String(profile?.id || exchanged.user_id || "");
    const username = profile?.username || "";
    const accountName = username ? `@${username}` : profile?.name || "Instagram account";

    // Username-first verification: the verified Instagram handle must
    // match the username the user entered before connecting.
    const pendingRow = await getIntegrationRow(userId, INSTAGRAM_PROVIDER, db).catch(() => null);
    const expectedUsername = getExpectedUsername(pendingRow);
    if (expectedUsername && !usernameMatches(expectedUsername, [username, profile?.name])) {
      const message = `That Instagram account does not match the username "@${expectedUsername}" you entered. Please sign in with the correct Instagram account and try again.`;
      await setIntegrationError(userId, INSTAGRAM_PROVIDER, message, supabase || undefined);
      return fail(message);
    }

    const { error: igError } = await db.from("integrations").upsert(
      {
        user_id: userId,
        provider: INSTAGRAM_PROVIDER,
        status: "connected",
        access_token: encryptSecret(longLived.accessToken),
        refresh_token: encryptSecret(longLived.accessToken),
        token_expires_at: new Date(Date.now() + Math.max(longLived.expiresIn - 86400, 3600) * 1000).toISOString(),
        account_id: accountId || null,
        account_name: accountName,
        connected_at: nowIso,
        last_error: null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,provider" }
    );
    if (igError) throw new Error(igError.message);
  } catch (err: any) {
    await setIntegrationError(userId, INSTAGRAM_PROVIDER, err?.message || "Instagram connection failed", supabase || undefined);
    return fail(`Could not complete Instagram sign in: ${err?.message || "Connection failed"}`);
  }

  return sendRedirect(event, `${origin}/integrations?instagram_connected=1`, 302);
});
