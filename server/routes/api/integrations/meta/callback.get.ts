import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  exchangeMetaCode,
  fetchMetaPages,
  getAppOrigin,
  getLongLivedMetaToken,
  getServiceClient,
  INSTAGRAM_PROVIDER,
  META_PROVIDER,
  setIntegrationError,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?meta_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`Meta sign-in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from Meta. Please try connecting again.");
  }

  const userId = await consumeOAuthState(query.state, META_PROVIDER);
  if (!userId) {
    return fail("Your Meta sign-in session expired. Please sign in and try again.");
  }

  const redirectUri = `${origin}/api/integrations/meta/callback`;
  const supabase = getServiceClient();
  const nowIso = new Date().toISOString();

  try {
    const shortLived = await exchangeMetaCode(query.code, redirectUri);
    const longLived = await getLongLivedMetaToken(shortLived);
    const { userId: metaUserId, userName, email, pages } = await fetchMetaPages(longLived);

    const firstPage = pages[0] || null;
    const firstInstagram = pages.find((p: any) => p.instagram)?.instagram || null;

    // Facebook Page connection (page token stored for page-level calls).
    const { error: metaError } = await supabase.from("integrations").upsert(
      {
        user_id: userId,
        provider: META_PROVIDER,
        status: "connected",
        access_token: firstPage?.accessToken || longLived,
        refresh_token: longLived,
        token_expires_at: new Date(Date.now() + 55 * 24 * 60 * 60 * 1000).toISOString(),
        account_id: firstPage?.id || metaUserId,
        account_name: firstPage?.name || userName || "Facebook account",
        google_email: email,
        connected_at: nowIso,
        last_error: null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,provider" }
    );
    if (metaError) throw new Error(metaError.message);

    // Instagram business account linked to one of the user's Pages.
    if (firstInstagram) {
      const igPage = pages.find((p: any) => p.instagram?.id === firstInstagram.id);
      const { error: igError } = await supabase.from("integrations").upsert(
        {
          user_id: userId,
          provider: INSTAGRAM_PROVIDER,
          status: "connected",
          access_token: igPage?.accessToken || longLived,
          refresh_token: longLived,
          token_expires_at: new Date(Date.now() + 55 * 24 * 60 * 60 * 1000).toISOString(),
          account_id: firstInstagram.id,
          account_name: firstInstagram.username
            ? `@${firstInstagram.username}`
            : firstInstagram.name || "Instagram account",
          google_email: email,
          connected_at: nowIso,
          last_error: null,
          updated_at: nowIso,
        },
        { onConflict: "user_id,provider" }
      );
      if (igError) throw new Error(igError.message);
    }
  } catch (err: any) {
    await setIntegrationError(userId, META_PROVIDER, err?.message || "Meta connection failed");
    return fail(`Could not complete Meta sign-in: ${err?.message || "Connection failed"}`);
  }

  return sendRedirect(event, `${origin}/integrations?meta_connected=1`, 302);
});
