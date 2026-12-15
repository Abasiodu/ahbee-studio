import { defineHandler } from "nitro";
import {
  createOAuthState,
  getAppOrigin,
  getTikTokConfig,
  TIKTOK_PROVIDER,
  TIKTOK_SCOPES,
  upsertIntegrationPending,
  verifyUser,
} from "../../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientKey } = getTikTokConfig();
  const userId = await verifyUser(event);

  await upsertIntegrationPending(userId, TIKTOK_PROVIDER);

  const state = await createOAuthState(userId, TIKTOK_PROVIDER);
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
