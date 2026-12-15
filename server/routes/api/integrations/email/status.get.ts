import { defineHandler } from "nitro";
import { EMAIL_PROVIDER, getIntegrationRow, toPublicStatus, verifyUserWithClient } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, EMAIL_PROVIDER, supabase);
  return { integration: toPublicStatus(row) };
});
