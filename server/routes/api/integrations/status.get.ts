import { defineHandler } from "nitro";
import { toPublicStatus, verifyUserWithClient } from "../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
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
