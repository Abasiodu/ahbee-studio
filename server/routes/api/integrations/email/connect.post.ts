import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import {
  EMAIL_PROVIDER,
  encryptApiKey,
  getServiceClient,
  verifyResendKey,
  verifyUser,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{ apiKey?: string; fromEmail?: string; fromName?: string }>(event);

  const apiKey = (body?.apiKey || "").trim();
  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: "Resend API key is required" });
  }

  // Verify the key against Resend before storing anything.
  const verification = await verifyResendKey(apiKey);
  if (!verification.ok) {
    throw createError({ statusCode: 400, statusMessage: verification.message });
  }

  const encrypted = encryptApiKey(apiKey);
  const supabase = getServiceClient();
  const { error } = await supabase.from("integrations").upsert(
    {
      user_id: userId,
      provider: EMAIL_PROVIDER,
      status: "connected",
      api_key_encrypted: encrypted,
      account_name: body?.fromName?.trim() || "Resend",
      account_id: body?.fromEmail?.trim() || null,
      connected_at: new Date().toISOString(),
      last_error: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,provider" }
  );

  if (error) {
    console.error("[email/connect] upsert failed:", error.message);
    throw createError({ statusCode: 500, statusMessage: "Could not save the email connection." });
  }

  return { ok: true };
});
