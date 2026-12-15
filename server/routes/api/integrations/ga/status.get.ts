import { defineHandler } from "nitro";
import { GA_PROVIDER, getIntegrationRow, toPublicStatus, verifyUserWithClient } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, GA_PROVIDER, supabase);
  return { integration: toPublicStatus(row) };
});
