import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUserWithClient, encryptSecret } from "../../utils/integrations";
import { verifyGeminiKey } from "../../utils/gemini";

/**
 * Save or remove the signed in user own Gemini key.
 * The key is verified with Google first, then stored encrypted on the
 * server. It is never returned to the browser.
 */
export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const body = await readBody<{ apiKey?: string; remove?: boolean }>(event);

  if (body?.remove) {
    const { error } = await supabase
      .from("profiles")
      .update({ gemini_api_key_encrypted: null, gemini_api_key: null, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) {
      console.error("[gemini-key] remove failed:", error.message);
      throw createError({ statusCode: 500, statusMessage: "Could not remove the saved Gemini key." });
    }
    return { ok: true, connected: false };
  }

  const apiKey = (body?.apiKey || "").trim();
  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: "Paste your Gemini API key first." });
  }

  const check = await verifyGeminiKey(apiKey);
  if (!check.ok) {
    throw createError({ statusCode: 400, statusMessage: check.message });
  }

  const encrypted = encryptSecret(apiKey);
  const { error } = await supabase
    .from("profiles")
    .update({ gemini_api_key_encrypted: encrypted, gemini_api_key: null, updated_at: new Date().toISOString() })
    .eq("id", userId);

  if (error) {
    console.error("[gemini-key] save failed:", error.message);
    throw createError({ statusCode: 500, statusMessage: "Could not save the Gemini key. Please try again." });
  }

  return { ok: true, connected: true, message: check.message };
});
