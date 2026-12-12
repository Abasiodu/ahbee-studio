import { defineHandler } from "nitro";
import { createError, getQuery, sendRedirect } from "nitro/h3";
import { getGoogleConfig, getServiceClient, GSC_PROVIDER, GSC_SCOPE } from "../../../../utils/gsc";
import { requirePlan } from "../../../../utils/plans";

export default defineHandler(async (event) => {
  const { clientId } = getGoogleConfig();
  const query = getQuery(event) as { token?: string; origin?: string };
  const token = query.token;
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  }

  const supabase = getServiceClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    throw createError({ statusCode: 401, statusMessage: "Invalid or expired session" });
  }
  const userId = data.user.id;

  // Connecting Search Console for visibility analysis requires Business Pro.
  await requirePlan(userId, "business_pro");

  // Mark the integration as pending while the user completes OAuth.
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
    throw createError({ statusCode: 500, statusMessage: `Database error: ${upsertError.message}` });
  }

  const origin = query.origin && /^https?:\/\//.test(query.origin) ? query.origin : "";
  const redirectUri = `${origin}/api/integrations/gsc/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GSC_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state: token,
  });

  return sendRedirect(event, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
});
