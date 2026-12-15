import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { GA_PROVIDER, getServiceClient, verifyUser } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const body = await readBody<{ propertyId?: string; propertyName?: string }>(event);
  if (!body?.propertyId) {
    throw createError({ statusCode: 400, statusMessage: "propertyId is required" });
  }

  const supabase = getServiceClient();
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
    .eq("provider", GA_PROVIDER);

  if (error) {
    console.error("[ga/select-property] update failed:", error.message);
    throw createError({ statusCode: 500, statusMessage: "Could not save the selected property." });
  }

  return { ok: true, property_id: body.propertyId };
});
