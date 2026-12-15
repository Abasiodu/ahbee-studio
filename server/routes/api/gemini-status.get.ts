import { defineHandler } from "nitro";
import { verifyUser, getServiceClient } from "../utils/integrations";
import { getPlatformGeminiKey, getUserGeminiKey } from "../utils/gemini";

/** Tells the browser whether Gemini is ready, without exposing any key. */
export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const userKey = await getUserGeminiKey(userId);
  const platformKey = getPlatformGeminiKey();
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("profiles")
    .select("gemini_api_key_encrypted")
    .eq("id", userId)
    .maybeSingle();

  return {
    hasUserKey: Boolean((data as any)?.gemini_api_key_encrypted || userKey),
    hasPlatformKey: Boolean(platformKey),
    ready: Boolean(userKey || platformKey),
  };
});
