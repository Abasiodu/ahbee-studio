import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  encryptSecret,
  exchangeGoogleCode,
  fetchGoogleEmail,
  GA_PROVIDER,
  getAppOrigin,
  getServiceClient,
  hasServiceRoleKey,
  setIntegrationError,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?ga_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`Google sign-in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from Google. Please try connecting again.");
  }

  const supabase = hasServiceRoleKey() ? getServiceClient() : null;
  const userId = await consumeOAuthState(query.state, GA_PROVIDER, supabase || undefined);
  if (!userId) {
    return fail("Your Google sign-in session expired. Please sign in and try again.");
  }

  const redirectUri = `${origin}/api/integrations/ga/callback`;
  let tokens: any;
  try {
    tokens = await exchangeGoogleCode(query.code, redirectUri);
  } catch (err: any) {
    await setIntegrationError(userId, GA_PROVIDER, err?.statusMessage || "Token exchange failed", supabase || undefined);
    return fail(`Could not complete Google sign-in: ${err?.statusMessage || "Token exchange failed"}`);
  }

  const googleEmail = await fetchGoogleEmail(tokens.access_token);
  const expiresAt = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();

  const db = supabase || getServiceClient();
  const { error: updateError } = await db
    .from("integrations")
    .update({
      status: "connected",
      access_token: encryptSecret(tokens.access_token),
      refresh_token: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : undefined,
      token_expires_at: expiresAt,
      google_email: googleEmail,
      connected_at: new Date().toISOString(),
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("provider", GA_PROVIDER);

  if (updateError) {
    console.error("[ga/callback] integrations update failed:", updateError.message);
    return fail("Connected to Google but could not save the connection. Please try again.");
  }

  return sendRedirect(event, `${origin}/integrations?ga_connected=1`, 302);
});
