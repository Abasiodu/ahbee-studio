import { defineHandler } from "nitro";
import {
  createOAuthState,
  getAppOrigin,
  getLinkedInConfig,
  LINKEDIN_PROVIDER,
  LINKEDIN_SCOPES,
  upsertIntegrationPending,
  verifyUser,
} from "../../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientId } = getLinkedInConfig();
  const userId = await verifyUser(event);

  await upsertIntegrationPending(userId, LINKEDIN_PROVIDER);

  const state = await createOAuthState(userId, LINKEDIN_PROVIDER);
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
