import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { getServiceClient, GSC_PROVIDER, verifyUser } from "../../../../utils/gsc";
import { requirePlan } from "../../../../utils/plans";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  // Selecting a visibility property requires Business Pro.
  await requirePlan(userId, "business_pro");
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
    .eq("provider", GSC_PROVIDER);

  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }

  return { ok: true, property_id: body.propertyId };
});
