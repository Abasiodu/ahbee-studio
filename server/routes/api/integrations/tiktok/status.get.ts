import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  TIKTOK_PROVIDER,
  toPublicStatus,
  verifyUser,
} from "../../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const row = await getIntegrationRow(userId, TIKTOK_PROVIDER);
  return { tiktok: toPublicStatus(row) };
});
