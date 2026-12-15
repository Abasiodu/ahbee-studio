import { defineHandler } from "nitro";
import {
  createOAuthState,
  GA_PROVIDER,
  GA_SCOPE,
  getAppOrigin,
  getGoogleConfig,
  upsertIntegrationPending,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { clientId } = getGoogleConfig();
  const { userId, supabase } = await verifyUserWithClient(event);

  await upsertIntegrationPending(userId, GA_PROVIDER, supabase);

  const state = await createOAuthState(userId, GA_PROVIDER, supabase);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/ga/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GA_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  };
});
