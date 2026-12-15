import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import {
  EMAIL_PROVIDER,
  EMAIL_PROVIDER_LABELS,
  encryptApiKey,
  getServiceClient,
  verifyEmailKey,
  verifyUser,
  type EmailProviderKey,
} from "../../../../utils/integrations";

const SUPPORTED: EmailProviderKey[] = ["sender", "brevo", "mailerlite", "resend"];

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{
    provider?: string;
    apiKey?: string;
    fromEmail?: string;
    fromName?: string;
  }>(event);

  const provider = (body?.provider || "sender") as EmailProviderKey;
  if (!SUPPORTED.includes(provider)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Choose Sender, Brevo or MailerLite as your email provider.",
    });
  }

  const apiKey = (body?.apiKey || "").trim();
  if (!apiKey) {
    throw createError({
      statusCode: 400,
      statusMessage: `${EMAIL_PROVIDER_LABELS[provider]} API key is required`,
    });
  }

  // Verify the key with the provider before storing anything.
  const verification = await verifyEmailKey(provider, apiKey);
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
      account_name: body?.fromName?.trim() || EMAIL_PROVIDER_LABELS[provider],
      account_id: body?.fromEmail?.trim() || null,
      config: JSON.stringify({ emailProvider: provider }),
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

  return { ok: true, provider };
});
