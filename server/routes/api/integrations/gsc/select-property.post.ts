import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUserWithClient } from "../../../../utils/integrations";
import { GSC_PROVIDER } from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  // TEMPORARY (pre-launch testing): visibility plan gate removed.
  // Restore `await requirePlan(userId, "business_pro")` before launch.
  const body = await readBody<{ propertyId?: string; propertyName?: string }>(event);
  if (!body?.propertyId) {
    throw createError({ statusCode: 400, statusMessage: "propertyId is required" });
  }

  const { error } = await supabase
    .from("integrations")
    .update({
      property_id: body.propertyId,
      property_name: body.propertyName || body.propertyId,
      status: "connected",
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("provider", GSC_PROVIDER);

  if (error) {
    console.error("[gsc/select-property] update failed:", error.message);
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }

  return { ok: true, property_id: body.propertyId };
});
