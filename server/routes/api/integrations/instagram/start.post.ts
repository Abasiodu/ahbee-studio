import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import {
  createOAuthState,
  getAppOrigin,
  getInstagramConfig,
  INSTAGRAM_PROVIDER,
  INSTAGRAM_SCOPES,
  normalizeUsername,
  upsertIntegrationPending,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientId } = getInstagramConfig();
  const { userId, supabase } = await verifyUserWithClient(event);

  // Username-first linking: the user types their Instagram handle first;
  // the callback verifies the OAuth profile matches it.
  const body = await readBody<{ username?: string }>(event).catch(() => ({} as { username?: string }));
  const expectedUsername = normalizeUsername(body?.username);

  await upsertIntegrationPending(userId, INSTAGRAM_PROVIDER, supabase, expectedUsername || undefined);

  const state = await createOAuthState(userId, INSTAGRAM_PROVIDER, supabase);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/instagram/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: INSTAGRAM_SCOPES,
    state,
  });

  return {
    authUrl: `https://www.instagram.com/oauth/authorize?${params.toString()}`,
  };
});
