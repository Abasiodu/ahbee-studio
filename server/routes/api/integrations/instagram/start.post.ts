import { defineHandler } from "nitro";
import {
  createOAuthState,
  getAppOrigin,
  getInstagramConfig,
  INSTAGRAM_PROVIDER,
  INSTAGRAM_SCOPES,
  upsertIntegrationPending,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientId } = getInstagramConfig();
  const { userId, supabase } = await verifyUserWithClient(event);

  await upsertIntegrationPending(userId, INSTAGRAM_PROVIDER, supabase);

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
