import { defineHandler } from "nitro";
import { verifyUserWithClient } from "../../utils/integrations";
import { getPlatformGeminiKey, getUserGeminiKey } from "../../utils/gemini";

/** Tells the browser whether Gemini is ready, without exposing any key. */
export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const userKey = await getUserGeminiKey(userId, supabase);
  const platformKey = getPlatformGeminiKey();

  return {
    hasUserKey: Boolean(userKey),
    hasPlatformKey: Boolean(platformKey),
    ready: Boolean(userKey || platformKey),
  };
});
