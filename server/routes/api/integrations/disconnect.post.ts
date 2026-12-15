import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import {
  decryptStoredSecret,
  getIntegrationRow,
  getServiceClient,
  verifyUser,
} from "../../../utils/integrations";

const KNOWN_PROVIDERS = new Set([
  "google_analytics",
  "google_search_console",
  "facebook",
  "meta_facebook",
  "instagram",
  "tiktok",
  "linkedin",
  "email_provider",
]);

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{ provider?: string }>(event);
  const provider = body?.provider;
  if (!provider || !KNOWN_PROVIDERS.has(provider)) {
    throw createError({ statusCode: 400, statusMessage: "provider is required" });
  }

  const supabase = getServiceClient();
  const row = await getIntegrationRow(userId, provider);

  // Best effort revocation with Google for Google providers.
  if (row && (provider === "google_analytics" || provider === "google_search_console")) {
    const tokenToRevoke = decryptStoredSecret(row.refresh_token) || decryptStoredSecret(row.access_token);
    if (tokenToRevoke) {
      try {
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: tokenToRevoke }),
        });
      } catch {
        // Non fatal. Local tokens are cleared below regardless.
      }
    }
  }

  const providersToDelete = provider === "facebook" ? ["facebook", "meta_facebook"] : [provider];
  const { error } = await supabase
    .from("integrations")
    .delete()
    .eq("user_id", userId)
    .in("provider", providersToDelete);

  if (error) {
    console.error("[integrations/disconnect] delete failed:", error.message);
    throw createError({ statusCode: 500, statusMessage: "Could not disconnect. Please try again." });
  }

  return { ok: true };
});
