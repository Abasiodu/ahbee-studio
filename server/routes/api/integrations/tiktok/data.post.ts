import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import {
  fetchTikTokProfile,
  getIntegrationRow,
  getValidTikTokToken,
  TIKTOK_PROVIDER,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, TIKTOK_PROVIDER, supabase);

  if (!row || row.status !== "connected") {
    throw createError({ statusCode: 404, statusMessage: "TikTok is not connected" });
  }

  const accessToken = await getValidTikTokToken(userId, supabase);
  const profile = await fetchTikTokProfile(accessToken).catch(() => ({}));

  return {
    tiktok: {
      account_name: row.account_name,
      account_id: row.account_id,
      display_name: profile.display_name || row.account_name,
      bio: profile.bio || null,
      follower_count: profile.follower_count ?? null,
      following_count: profile.following_count ?? null,
      likes_count: profile.likes_count ?? null,
      video_count: profile.video_count ?? null,
    },
  };
});
