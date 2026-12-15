import { defineHandler } from "nitro";
import {
  FACEBOOK_PROVIDER,
  getIntegrationRow,
  toPublicStatus,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, FACEBOOK_PROVIDER, supabase);
  return { facebook: toPublicStatus(row) };
});
