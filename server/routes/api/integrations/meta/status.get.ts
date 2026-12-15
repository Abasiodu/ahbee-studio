import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  INSTAGRAM_PROVIDER,
  META_PROVIDER,
  toPublicStatus,
  verifyUser,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const [meta, instagram] = await Promise.all([
    getIntegrationRow(userId, META_PROVIDER),
    getIntegrationRow(userId, INSTAGRAM_PROVIDER),
  ]);
  return { meta: toPublicStatus(meta), instagram: toPublicStatus(instagram) };
});
