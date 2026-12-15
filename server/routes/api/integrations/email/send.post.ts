import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import {
  decryptApiKey,
  EMAIL_PROVIDER,
  getIntegrationRow,
  getResendConfig,
  sendEmailViaProvider,
  verifyUserWithClient,
  type EmailProviderKey,
} from "../../../../utils/integrations";

function storedEmailProvider(row: any): EmailProviderKey {
  if (row?.config) {
    try {
      const parsed = JSON.parse(row.config);
      if (parsed?.emailProvider === "brevo" || parsed?.emailProvider === "mailerlite" || parsed?.emailProvider === "sender") {
        return parsed.emailProvider;
      }
    } catch {
      // Fall through to legacy Resend handling.
    }
  }
  return "resend";
}

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const body = await readBody<{ to?: string[]; subject?: string; html?: string; text?: string }>(event);

  if (!body?.to?.length || !body?.subject || (!body?.html && !body?.text)) {
    throw createError({ statusCode: 400, statusMessage: "to, subject, and html or text are required" });
  }

  const row = await getIntegrationRow(userId, EMAIL_PROVIDER, supabase);
  if (!row || row.status !== "connected" || !row.api_key_encrypted) {
    throw createError({ statusCode: 404, statusMessage: "Email provider is not connected" });
  }

  const provider = storedEmailProvider(row);

  let apiKey: string;
  try {
    apiKey = decryptApiKey(row.api_key_encrypted);
  } catch {
    if (provider !== "resend") {
      throw createError({
        statusCode: 500,
        statusMessage: "Your saved email key could not be read. Please reconnect your email provider.",
      });
    }
    apiKey = getResendConfig().apiKey;
  }

  const fromEmail = row.account_id || "onboarding@resend.dev";
  const fromName = row.account_name || "Ahbee AI";

  const result = await sendEmailViaProvider({
    provider,
    apiKey,
    fromEmail,
    fromName,
    to: body.to,
    subject: body.subject,
    html: body.html,
    text: body.text,
  });

  if (!result.ok) {
    throw createError({ statusCode: 502, statusMessage: result.message || "Email send failed" });
  }

  return { ok: true, id: result.id || null, provider };
});
