import { defineHandler } from "nitro";
import { getServiceClient, toPublicStatus, verifyUser } from "../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("integrations")
    .select("*")
    .eq("user_id", userId)
    .order("provider", { ascending: true });
  if (error) {
    console.error("[integrations/status] query failed:", error.message);
    return { integrations: [] };
  }
  return { integrations: (data || []).map(toPublicStatus) };
});
