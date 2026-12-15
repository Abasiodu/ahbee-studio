import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import {
  decryptStoredSecret,
  getIntegrationRow,
  INSTAGRAM_PROVIDER,
  instagramGraphFetch,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, INSTAGRAM_PROVIDER, supabase);
  const accessToken = decryptStoredSecret(row?.access_token);

  if (!row || row.status !== "connected" || !accessToken) {
    throw createError({ statusCode: 404, statusMessage: "Instagram is not connected" });
  }

  const profile = await instagramGraphFetch(
    "/me?fields=id,username,name,biography,followers_count,media_count",
    accessToken
  ).catch(() => null);

  return {
    instagram: {
      account_name: row.account_name,
      account_id: row.account_id,
      username: profile?.username || null,
      followers_count: profile?.followers_count ?? null,
      media_count: profile?.media_count ?? null,
      biography: profile?.biography || null,
    },
  };
});
