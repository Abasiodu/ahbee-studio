import { defineHandler } from "nitro";
import {
  createOAuthState,
  FACEBOOK_GRAPH_VERSION,
  FACEBOOK_PROVIDER,
  FACEBOOK_SCOPES,
  getAppOrigin,
  getFacebookConfig,
  upsertIntegrationPending,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { appId } = getFacebookConfig();
  const { userId, supabase } = await verifyUserWithClient(event);

  await upsertIntegrationPending(userId, FACEBOOK_PROVIDER, supabase);

  const state = await createOAuthState(userId, FACEBOOK_PROVIDER, supabase);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/facebook/callback`;

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: FACEBOOK_SCOPES,
    state,
  });

  return {
    authUrl: `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth?${params.toString()}`,
  };
});
