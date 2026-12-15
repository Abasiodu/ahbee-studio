import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  encryptSecret,
  exchangeLinkedInCode,
  fetchLinkedInProfile,
  getAppOrigin,
  getExpectedUsername,
  getIntegrationRow,
  getServiceClient,
  hasServiceRoleKey,
  LINKEDIN_PROVIDER,
  setIntegrationError,
  usernameMatches,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?linkedin_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`LinkedIn sign in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from LinkedIn. Please try connecting again.");
  }

  const supabase = hasServiceRoleKey() ? getServiceClient() : null;
  const userId = await consumeOAuthState(query.state, LINKEDIN_PROVIDER, supabase || undefined);
  if (!userId) {
    return fail("Your LinkedIn sign in session expired. Please sign in and try again.");
  }

  const redirectUri = `${origin}/api/integrations/linkedin/callback`;
  const db = supabase || getServiceClient();
  const nowIso = new Date().toISOString();

  try {
    const tokens = await exchangeLinkedInCode(query.code, redirectUri);
    const profile = await fetchLinkedInProfile(tokens.access_token).catch(() => ({}));

    const displayName =
      [profile.given_name, profile.family_name].filter(Boolean).join(" ").trim() ||
      profile.name ||
      "LinkedIn account";

    // Username-first verification: the verified LinkedIn profile must
    // match the username (public profile slug or name) entered before
    // connecting.
    const pendingRow = await getIntegrationRow(userId, LINKEDIN_PROVIDER, db).catch(() => null);
    const expectedUsername = getExpectedUsername(pendingRow);
    if (
      expectedUsername &&
      !usernameMatches(expectedUsername, [
        profile.vanityName,
        profile.publicProfileUrl,
        displayName,
        profile.email,
        profile.sub,
      ])
    ) {
      const message = `That LinkedIn profile does not match the username "${expectedUsername}" you entered. Please sign in with the correct LinkedIn account and try again.`;
      await setIntegrationError(userId, LINKEDIN_PROVIDER, message, supabase || undefined);
      return fail(message);
    }

    const { error: liError } = await db.from("integrations").upsert(
      {
        user_id: userId,
        provider: LINKEDIN_PROVIDER,
        status: "connected",
        access_token: encryptSecret(tokens.access_token),
        refresh_token: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
        token_expires_at: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
        account_id: profile.sub || null,
        account_name: displayName,
        google_email: profile.email || null,
        connected_at: nowIso,
        last_error: null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,provider" }
    );
    if (liError) throw new Error(liError.message);
  } catch (err: any) {
    await setIntegrationError(userId, LINKEDIN_PROVIDER, err?.message || "LinkedIn connection failed", supabase || undefined);
    return fail(`Could not complete LinkedIn sign in: ${err?.message || "Connection failed"}`);
  }

  return sendRedirect(event, `${origin}/integrations?linkedin_connected=1`, 302);
});
