import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  INSTAGRAM_PROVIDER,
  toPublicStatus,
  verifyUser,
} from "../../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId, INSTAGRAM_PROVIDER);
  return { instagram: toPublicStatus(row) };
});
