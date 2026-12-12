import { defineHandler } from "nitro";
import { googleFetch, verifyUser } from "../../../../utils/gsc";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const data = await googleFetch(userId, "/webmasters/v3/sites");
  const sites = (data.siteEntry || []).map((s: any) => ({
    siteUrl: s.siteUrl,
    permissionLevel: s.permissionLevel,
  }));
  return { sites };
});
