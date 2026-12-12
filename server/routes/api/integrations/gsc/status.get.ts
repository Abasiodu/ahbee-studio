import { defineHandler } from "nitro";
import { getIntegrationRow, toPublicStatus, verifyUser } from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId);
  return { integration: toPublicStatus(row) };
});
