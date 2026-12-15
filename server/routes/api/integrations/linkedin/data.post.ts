import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import {
  fetchLinkedInProfile,
  getIntegrationRow,
  getValidLinkedInToken,
  LINKEDIN_PROVIDER,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, LINKEDIN_PROVIDER, supabase);

  if (!row || row.status !== "connected") {
    throw createError({ statusCode: 404, statusMessage: "LinkedIn is not connected" });
  }

  const accessToken = await getValidLinkedInToken(userId, supabase);
  const profile = await fetchLinkedInProfile(accessToken).catch(() => ({}));

  return {
    linkedin: {
      account_name: row.account_name,
      account_id: row.account_id,
      name: profile.name || row.account_name,
      email: profile.email || row.google_email || null,
      headline: profile.headline || null,
      picture: profile.picture || null,
    },
  };
});
