import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getServiceClient, GSC_PROVIDER, verifyUser } from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const supabase = getServiceClient();

  // Best-effort token revocation with Google.
  const { data: row } = await supabase
    .from("integrations")
    .select("access_token, refresh_token")
    .eq("user_id", userId)
    .eq("provider", GSC_PROVIDER)
    .maybeSingle();

  const tokenToRevoke = row?.refresh_token || row?.access_token;
  if (tokenToRevoke) {
    try {
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: tokenToRevoke }),
      });
    } catch {
      // Non-fatal: we still clear local tokens below.
    }
  }

  const { error } = await supabase
    .from("integrations")
    .delete()
    .eq("user_id", userId)
    .eq("provider", GSC_PROVIDER);

  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }

  return { ok: true };
});
