import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import {
  decryptStoredSecret,
  FACEBOOK_PROVIDER,
  facebookGraphFetch,
  getIntegrationRow,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, FACEBOOK_PROVIDER, supabase);
  const accessToken = decryptStoredSecret(row?.access_token);

  if (!row || row.status !== "connected" || !accessToken) {
    throw createError({ statusCode: 404, statusMessage: "Facebook is not connected" });
  }

  const pageId = row.account_id;
  const insights = pageId
    ? await facebookGraphFetch(
        `/${pageId}/insights?metric=page_impressions,page_engaged_users&period=day`,
        accessToken
      ).catch(() => null)
    : null;

  return {
    facebook: {
      account_name: row.account_name,
      account_id: row.account_id,
      insights: insights?.data || [],
    },
  };
});
