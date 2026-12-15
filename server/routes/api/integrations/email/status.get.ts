import { defineHandler } from "nitro";
import { EMAIL_PROVIDER, getIntegrationRow, toPublicStatus, verifyUser } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId, EMAIL_PROVIDER);
  return { integration: toPublicStatus(row) };
});
