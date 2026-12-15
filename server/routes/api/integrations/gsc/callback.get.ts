import { defineHandler } from "nitro";
import { getQuery, sendRedirect } from "nitro/h3";
import {
  consumeOAuthState,
  encryptSecret,
  getAppOrigin,
  getGoogleConfig,
  getServiceClient,
  hasServiceRoleKey,
  GSC_PROVIDER,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getAppOrigin(event);

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?gsc_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`Google sign-in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from Google. Please try connecting again.");
  }

  // The state is a random single-use nonce minted by /gsc/start — never a
  // session token. Consuming it binds this callback to the user who
  // initiated the flow and prevents replay/CSRF.
  const supabase = hasServiceRoleKey() ? getServiceClient() : null;
  const userId = await consumeOAuthState(query.state, GSC_PROVIDER, supabase || undefined);
  if (!userId) {
    return fail("Your Google sign-in session expired. Please sign in and try again.");
  }

  // TEMPORARY (pre-launch testing): visibility plan gate removed.
  // Restore the getUserPlan/hasPlanAtLeast Business Pro check before launch.

  const { clientId, clientSecret } = getGoogleConfig();
  const redirectUri = `${origin}/api/integrations/gsc/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: query.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokens: any = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokens.access_token) {
    const message = tokens.error_description || tokens.error || `Token exchange failed (${tokenRes.status})`;
    const db = supabase || getServiceClient();
    await db
      .from("integrations")
      .update({ status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("provider", GSC_PROVIDER);
    return fail(`Could not complete Google sign-in: ${message}`);
  }

  // Fetch the connected Google account email (best effort).
  let googleEmail: string | null = null;
  try {
    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (profileRes.ok) {
      const profile: any = await profileRes.json();
      googleEmail = profile.email || null;
    }
  } catch {
    // Non-fatal: email is informational only.
  }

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
    .eq("provider", GSC_PROVIDER);

  if (updateError) {
    return fail(`Connected to Google but could not save the connection: ${updateError.message}`);
  }

  return sendRedirect(event, `${origin}/integrations?gsc_connected=1`, 302);
});
