import { defineHandler } from "nitro";
import { googleFetch, verifyUser } from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  // TEMPORARY (pre-launch testing): visibility plan gate removed.
  // Restore `await requirePlan(userId, "business_pro")` before launch.
  const data = await googleFetch(userId, "/webmasters/v3/sites");
  const sites = (data.siteEntry || []).map((s: any) => ({
    siteUrl: s.siteUrl,
    permissionLevel: s.permissionLevel,
  }));
  return { sites };
});
