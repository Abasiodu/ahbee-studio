import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import {
  createOAuthState,
  getAppOrigin,
  getLinkedInConfig,
  LINKEDIN_PROVIDER,
  LINKEDIN_SCOPES,
  normalizeUsername,
  upsertIntegrationPending,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientId } = getLinkedInConfig();
  const { userId, supabase } = await verifyUserWithClient(event);

  // Username-first linking: the user types their LinkedIn public profile
  // slug first; the callback verifies the OAuth profile matches it.
  const body = await readBody<{ username?: string }>(event).catch(() => ({} as { username?: string }));
  const expectedUsername = normalizeUsername(body?.username);

  await upsertIntegrationPending(userId, LINKEDIN_PROVIDER, supabase, expectedUsername || undefined);

  const state = await createOAuthState(userId, LINKEDIN_PROVIDER, supabase);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/linkedin/callback`;

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: LINKEDIN_SCOPES,
  });

  return {
    authUrl: `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`,
  };
});
