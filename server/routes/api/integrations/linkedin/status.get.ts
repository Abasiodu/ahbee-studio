import { defineHandler } from "nitro";
import {
  getIntegrationRow,
  LINKEDIN_PROVIDER,
  toPublicStatus,
  verifyUserWithClient,
} from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const row = await getIntegrationRow(userId, LINKEDIN_PROVIDER, supabase);
  return { linkedin: toPublicStatus(row) };
});
