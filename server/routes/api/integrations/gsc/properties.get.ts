import { defineHandler } from "nitro";
import { googleFetch, verifyUser } from "../../../../utils/gsc";
import { requirePlan } from "../../../../utils/plans";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  // Listing Search Console properties is part of website visibility analysis.
  await requirePlan(userId, "business_pro");
  const data = await googleFetch(userId, "/webmasters/v3/sites");
  const sites = (data.siteEntry || []).map((s: any) => ({
    siteUrl: s.siteUrl,
    permissionLevel: s.permissionLevel,
  }));
  return { sites };
});
