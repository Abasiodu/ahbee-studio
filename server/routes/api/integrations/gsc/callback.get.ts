import { defineHandler } from "nitro";
import { createError, getQuery, getRequestURL, sendRedirect } from "nitro/h3";
import { getGoogleConfig, getServiceClient, GSC_PROVIDER } from "../../../../utils/gsc";
import { getUserPlan, hasPlanAtLeast } from "../../../../utils/plans";

export default defineHandler(async (event) => {
  const query = getQuery(event) as { code?: string; state?: string; error?: string };
  const origin = getRequestURL(event).origin;

  const fail = (message: string) =>
    sendRedirect(event, `${origin}/integrations?gsc_error=${encodeURIComponent(message)}`, 302);

  if (query.error) {
    return fail(`Google sign-in was cancelled or failed (${query.error}).`);
  }
  if (!query.code || !query.state) {
    return fail("Missing authorization code from Google. Please try connecting again.");
  }

  const supabase = getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.getUser(query.state);
  if (userError || !userData?.user) {
    return fail("Your session expired during Google sign-in. Please sign in and try again.");
  }
  const userId = userData.user.id;

  // Visibility analysis is Business Pro only — refuse to store tokens for
  // lower plans (e.g. if a subscription lapsed mid-OAuth).
  const plan = await getUserPlan(userId);
  if (!hasPlanAtLeast(plan, "business_pro")) {
    return fail(
      "Google Search Console visibility analysis requires the Business Pro plan ($15/month). Upgrade at /pricing, then connect again."
    );
  }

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
    await supabase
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
  const { error: updateError } = await supabase
    .from("integrations")
    .update({
      status: "connected",
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || undefined,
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
