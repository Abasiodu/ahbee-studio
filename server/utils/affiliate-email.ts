import { EMAIL_PROVIDER, decryptStoredSecret, getAppOrigin, getServiceClient, sendEmailViaProvider, type EmailProviderKey } from "./integrations";

const emailProviders = new Set<EmailProviderKey>(["sender", "brevo", "mailerlite", "resend"]);

export async function sendAffiliateStatusEmail(event: any, input: { to: string; status: "approved" | "declined"; name: string; reason?: string; code?: string }) {
  const db = getServiceClient();
  const { data: admins } = await db.from("admin_users").select("user_id").limit(20);
  const ids = (admins || []).map((row: { user_id: string }) => row.user_id);
  if (!ids.length) return false;
  const { data: integrations } = await db.from("integrations").select("config,api_key_encrypted").in("user_id", ids).eq("provider", EMAIL_PROVIDER).eq("status", "connected").limit(1);
  const integration = integrations?.[0];
  if (!integration?.config) return false;
  let config: Record<string, unknown>;
  try { config = JSON.parse(integration.config); } catch { return false; }
  const provider = config.emailProvider;
  const apiKey = decryptStoredSecret(integration.api_key_encrypted);
  const fromEmail = typeof config.fromEmail === "string" ? config.fromEmail.trim() : "";
  const fromName = typeof config.fromName === "string" ? config.fromName.trim() : "Ahbee AI";
  if (typeof provider !== "string" || !emailProviders.has(provider as EmailProviderKey) || !apiKey || !fromEmail) return false;
  const origin = getAppOrigin(event);
  const text = input.status === "approved"
    ? `Hello ${input.name},\n\nYour Ahbee AI affiliate application has been approved.\n\nAffiliate code: ${input.code}\nReferral link: ${origin}/register?ref=${encodeURIComponent(input.code || "")}\n\nSign in to Ahbee AI and open Affiliate Wallet to create your four-digit PIN and activate it.`
    : `Hello ${input.name},\n\nYour Ahbee AI affiliate application was declined.\n\nReason: ${input.reason || "No reason provided."}\n\nYou can review your application status in Affiliate Wallet.`;
  const result = await sendEmailViaProvider({ provider: provider as EmailProviderKey, apiKey, fromEmail, fromName, to: [input.to], subject: input.status === "approved" ? "Your Ahbee AI affiliate application is approved" : "Update on your Ahbee AI affiliate application", text });
  return result.ok;
}
