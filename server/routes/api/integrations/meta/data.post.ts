import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import {
  getIntegrationRow,
  INSTAGRAM_PROVIDER,
  metaGraphFetch,
  META_PROVIDER,
} from "../../../../utils/integrations";
import { verifyUser } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);

  const metaRow = await getIntegrationRow(userId, META_PROVIDER);
  const igRow = await getIntegrationRow(userId, INSTAGRAM_PROVIDER);

  const result: any = { facebook: null, instagram: null };

  if (metaRow?.status === "connected" && metaRow.access_token) {
    try {
      const pageId = metaRow.account_id;
      const insights = pageId
        ? await metaGraphFetch(
            `/${pageId}/insights?metric=page_impressions,page_engaged_users&period=day`,
            metaRow.access_token
          ).catch(() => null)
        : null;
      result.facebook = {
        account_name: metaRow.account_name,
        account_id: metaRow.account_id,
        insights: insights?.data || [],
      };
    } catch {
      result.facebook = { account_name: metaRow.account_name, account_id: metaRow.account_id, insights: [] };
    }
  }

  if (igRow?.status === "connected" && igRow.access_token && igRow.account_id) {
    try {
      const profile = await metaGraphFetch(
        `/${igRow.account_id}?fields=username,name,biography,followers_count,media_count`,
        igRow.access_token
      );
      result.instagram = {
        account_name: igRow.account_name,
        account_id: igRow.account_id,
        username: profile.username || null,
        followers_count: profile.followers_count ?? null,
        media_count: profile.media_count ?? null,
      };
    } catch {
      result.instagram = { account_name: igRow.account_name, account_id: igRow.account_id };
    }
  }

  if (!result.facebook && !result.instagram) {
    throw createError({ statusCode: 404, statusMessage: "Meta or Instagram is not connected" });
  }

  return result;
});
