import { defineHandler } from "nitro";
import { GA_PROVIDER, getIntegrationRow, toPublicStatus, verifyUser } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId, GA_PROVIDER);
  return { integration: toPublicStatus(row) };
});
