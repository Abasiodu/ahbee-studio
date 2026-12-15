import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  TIKTOK_PROVIDER,
  toPublicStatus,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, TIKTOK_PROVIDER, supabase);
  return { tiktok: toPublicStatus(row) };
});
