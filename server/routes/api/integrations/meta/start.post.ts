import { defineHandler } from "nitro";
import {
  createOAuthState,
  getAppOrigin,
  getMetaConfig,
  META_PROVIDER,
  META_SCOPES,
  upsertIntegrationPending,
  verifyUser,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { appId } = getMetaConfig();
  const userId = await verifyUser(event);

  await upsertIntegrationPending(userId, META_PROVIDER);

  const state = await createOAuthState(userId, META_PROVIDER);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/meta/callback`;

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: META_SCOPES,
    state,
  });

  return {
    authUrl: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`,
  };
});
