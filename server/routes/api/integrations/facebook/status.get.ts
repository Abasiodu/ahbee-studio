import { defineHandler } from "nitro";
import {
  FACEBOOK_PROVIDER,
  getIntegrationRow,
  toPublicStatus,
  verifyUser,
} from "../../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId, FACEBOOK_PROVIDER);
  return { facebook: toPublicStatus(row) };
});
