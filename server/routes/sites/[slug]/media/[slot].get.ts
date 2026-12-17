import { defineHandler } from "nitro";
import { createError, getRouterParam, sendRedirect, setResponseHeaders } from "nitro/h3";
import { getPublishedWebsite, publicSitesClient } from "../../../../utils/public-sites-client";
import { websiteMediaGroup, type WebsiteMediaSlot } from "../../../../../src/lib/website-media";

export default defineHandler(async (event) => {
  setResponseHeaders(event, { "cache-control": "no-store", "referrer-policy": "no-referrer" });
  const { id, snapshot } = await getPublishedWebsite(getRouterParam(event, "slug"));
  const slot = getRouterParam(event, "slot") as WebsiteMediaSlot;
  if (!snapshot.design.mediaSlots?.includes(slot)) throw createError({ statusCode: 404, statusMessage: "Media not found" });
  const { data, error } = await publicSitesClient.storage.from(websiteMediaGroup(slot).bucket).createSignedUrl(`${id}/${slot}`, 60);
  if (error) throw createError({ statusCode: 404, statusMessage: "Media not found" });
  return sendRedirect(event, data.signedUrl, 302);
});
