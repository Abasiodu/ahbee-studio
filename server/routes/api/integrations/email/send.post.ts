import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import {
  decryptApiKey,
  EMAIL_PROVIDER,
  getIntegrationRow,
  getResendConfig,
  verifyUser,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{ to?: string[]; subject?: string; html?: string; text?: string }>(event);

  if (!body?.to?.length || !body?.subject || (!body?.html && !body?.text)) {
    throw createError({ statusCode: 400, statusMessage: "to, subject, and html or text are required" });
  }

  const row = await getIntegrationRow(userId, EMAIL_PROVIDER);
  if (!row || row.status !== "connected" || !row.api_key_encrypted) {
    throw createError({ statusCode: 404, statusMessage: "Email provider is not connected" });
  }

  // Prefer the user's own verified Resend key; fall back to the platform key.
  let apiKey: string;
  try {
    apiKey = decryptApiKey(row.api_key_encrypted);
  } catch {
    apiKey = getResendConfig().apiKey;
  }

  const fromEmail = row.account_id || "onboarding@resend.dev";
  const fromName = row.account_name || "Ahbee AI";
  const from = fromName && fromName !== "Resend" ? `${fromName} <${fromEmail}>` : fromEmail;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: body.to,
      subject: body.subject,
      html: body.html,
      text: body.text,
    }),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw createError({
      statusCode: 502,
      statusMessage: data?.message || `Email send failed (HTTP ${res.status})`,
    });
  }

  return { ok: true, id: data.id || null };
});
