import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  LINKEDIN_PROVIDER,
  toPublicStatus,
  verifyUser,
} from "../../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId, LINKEDIN_PROVIDER);
  return { linkedin: toPublicStatus(row) };
});
