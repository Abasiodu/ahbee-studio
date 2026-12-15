import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import {
  createOAuthState,
  getAppOrigin,
  getTikTokConfig,
  normalizeUsername,
  TIKTOK_PROVIDER,
  TIKTOK_SCOPES,
  upsertIntegrationPending,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientKey } = getTikTokConfig();
  const { userId, supabase } = await verifyUserWithClient(event);

  // Username-first linking: the user types their TikTok handle first;
  // the callback verifies the OAuth profile matches it.
  const body = await readBody<{ username?: string }>(event).catch(() => ({} as { username?: string }));
  const expectedUsername = normalizeUsername(body?.username);

  await upsertIntegrationPending(userId, TIKTOK_PROVIDER, supabase, expectedUsername || undefined);

  const state = await createOAuthState(userId, TIKTOK_PROVIDER, supabase);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/tiktok/callback`;

  const params = new URLSearchParams({
    client_key: clientKey,
    scope: TIKTOK_SCOPES,
    response_type: "code",
    redirect_uri: redirectUri,
    state,
  });

  return {
    authUrl: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
  };
});
