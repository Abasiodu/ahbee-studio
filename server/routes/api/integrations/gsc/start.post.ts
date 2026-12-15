import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import {
  createOAuthState,
  getAppOrigin,
  getGoogleConfig,
  getServiceClient,
  GSC_PROVIDER,
  GSC_SCOPE,
  verifyUser,
} from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const { clientId } = getGoogleConfig();

  // Authenticate via the Authorization: Bearer header — the access token
  // is never placed in a URL. verifyUser logs the underlying Supabase
  // error (never the token) and maps API-key misconfiguration to 503.
  const userId = await verifyUser(event);

  // TEMPORARY (pre-launch testing): visibility plan gate removed.
  // Restore `await requirePlan(userId, "business_pro")` before launch.

  // Mark the integration as pending while the user completes OAuth.
  const supabase = getServiceClient();
  const { error: upsertError } = await supabase.from("integrations").upsert(
    {
      user_id: userId,
      provider: GSC_PROVIDER,
      status: "pending",
      last_error: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,provider" }
  );
  if (upsertError) {
    console.error("[gsc/start] integrations upsert failed:", upsertError.message);
    throw createError({
      statusCode: 500,
      statusMessage: "Could not start Google sign-in. Please try again.",
    });
  }

  // Random single-use state nonce (only its hash is stored server-side).
  const state = await createOAuthState(userId);
  const redirectUri = `${getAppOrigin(event)}/api/integrations/gsc/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GSC_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  };
});
