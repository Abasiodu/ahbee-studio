import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  INSTAGRAM_PROVIDER,
  toPublicStatus,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, INSTAGRAM_PROVIDER, supabase);
  return { instagram: toPublicStatus(row) };
});
