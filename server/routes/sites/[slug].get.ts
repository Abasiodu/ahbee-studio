import { defineHandler } from "nitro";
import { createError, getQuery, getRequestURL, getRouterParam, setResponseHeaders } from "nitro/h3";
import { getPublishedWebsite } from "../../utils/public-sites-client";
import { renderWebsite } from "../../utils/published-website";
import type { WebsiteMediaUrls } from "../../../src/lib/website-media";

export default defineHandler(async (event) => {
  setResponseHeaders(event, {
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; img-src 'self' https:; media-src 'self' https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  const slug = getRouterParam(event, "slug");
  const { snapshot } = await getPublishedWebsite(slug);
  const rawPage = getQuery(event).page ?? "1";
  const pageIndex = typeof rawPage === "string" && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) - 1 : -1;
  if (!snapshot.design.pages[pageIndex]) throw createError({ statusCode: 404, statusMessage: "Page not found" });
  const basePath = `/sites/${slug}`;
  const canonical = new URL(pageIndex ? `${basePath}?page=${pageIndex + 1}` : basePath, getRequestURL(event).origin);
  const urls: WebsiteMediaUrls = Object.fromEntries((snapshot.design.mediaSlots || []).map((slot) => [slot, `${basePath}/media/${slot}`]));
  setResponseHeaders(event, { "content-type": "text/html; charset=utf-8" });
  return renderWebsite(snapshot, pageIndex, canonical, basePath, urls);
});
