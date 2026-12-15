import { defineHandler } from "nitro";
import { getIntegrationRow, toPublicStatus, verifyUserWithClient } from "../../../../utils/integrations";
import { GSC_PROVIDER } from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, GSC_PROVIDER, supabase);
  return { integration: toPublicStatus(row) };
});
