import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { verifyUser } from "../../utils/gsc";
import { requirePlan } from "../../utils/plans";

function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127));
  }
  const value = address.toLowerCase();
  return /^2[0-9a-f]{3}:/.test(value) && !value.startsWith("2001:db8:");
}

async function validatePublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Invalid protocol");
  if (url.username || url.password) throw new Error("Credentials are not allowed");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) throw new Error("Private destination blocked");
}

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  await requirePlan(userId, "business_pro");

  const body = await readBody<{ url: string }>(event);

  if (!body?.url) {
    throw createError({
      statusCode: 400,
      statusMessage: "URL is required",
    });
  }

  let url: URL;
  try {
    url = new URL(body.url);
    await validatePublicUrl(url);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "URL must use HTTP(S) and resolve to a public address." });
  }

  try {
    const startTime = Date.now();
    const response = await fetch(url.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Ahbee AI SEO Audit Bot/1.0", Range: "bytes=0-1048575" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw createError({ statusCode: 502, statusMessage: "Website redirect could not be safely followed." });
      const redirected = new URL(location, url);
      await validatePublicUrl(redirected);
      throw createError({ statusCode: 400, statusMessage: "Redirected websites are not supported for audits." });
    }
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > 1_048_576) throw createError({ statusCode: 413, statusMessage: "Website response is too large." });

    if (!response.ok) {
      throw createError({ statusCode: 502, statusMessage: "The website could not be audited." });
    }

    const reader = response.body?.getReader();
    if (!reader) throw createError({ statusCode: 502, statusMessage: "Website response was empty." });
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_048_576) {
        await reader.cancel();
        throw createError({ statusCode: 413, statusMessage: "Website response is too large." });
      }
      chunks.push(value);
    }
    const html = new TextDecoder().decode(Buffer.concat(chunks));
    const loadTime = Date.now() - startTime;

    // Parse basic SEO elements
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : null;

    const metaDescMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i);
    const metaDescription = metaDescMatch ? metaDescMatch[1].trim() : null;

    // Extract heading structure
    const headingMatches = html.match(/<h([1-6])[^>]*>([^<]*)<\/h[1-6]>/gi);
    const headingStructure = headingMatches
      ? headingMatches.map((h) => {
        const levelMatch = h.match(/<h([1-6])/i);
        const textMatch = h.match(/>([^<]*)</i);
        return {
          level: levelMatch ? parseInt(levelMatch[1]) : 0,
          text: textMatch ? textMatch[1].trim() : "",
        };
      })
      : [];

    // Extract images and check alt text
    const imgMatches = html.match(/<img[^>]*>/gi);
    const images = imgMatches ? imgMatches.length : 0;
    const imagesWithoutAlt = imgMatches
      ? imgMatches.filter((img) => !/alt=["']/i.test(img)).length
      : 0;

    // Extract links
    const linkMatches = html.match(/<a[^>]*href=["']([^"']*)["']/gi);
    const links = linkMatches ? linkMatches.length : 0;

    // Basic technical SEO checks
    const hasViewport = /<meta[^>]*name=["']viewport["']/i.test(html);
    const hasCanonical = /<link[^>]*rel=["']canonical["']/i.test(html);
    const hasRobots = /<meta[^>]*name=["']robots["']/i.test(html);
    const hasOpenGraph = /<meta[^>]*property=["']og:/i.test(html);

    // Mobile friendly check (viewport meta tag)
    const mobileFriendly = hasViewport;

    // Calculate a simple score based on available data
    let score = 0;
    let maxScore = 0;

    if (title) { score += 20; } maxScore += 20;
    if (metaDescription) { score += 20; } maxScore += 20;
    if (headingStructure.length > 0) { score += 15; } maxScore += 15;
    if (images === 0 || imagesWithoutAlt === 0) { score += 15; } maxScore += 15;
    if (hasViewport) { score += 15; } maxScore += 15;
    if (hasCanonical) { score += 15; } maxScore += 15;

    const overallScore = maxScore > 0 ? Math.round((score / maxScore) * 100) : null;

    // Build recommendations
    const recommendations: string[] = [];
    if (!title) recommendations.push("Add a descriptive page title (title tag)");
    if (!metaDescription) recommendations.push("Add a meta description tag");
    if (title && title.length > 60) recommendations.push("Page title is too long (recommended: under 60 characters)");
    if (metaDescription && metaDescription.length > 160) recommendations.push("Meta description is too long (recommended: under 160 characters)");
    if (headingStructure.length === 0) recommendations.push("Add heading structure (H1-H6 tags)");
    if (imagesWithoutAlt > 0) recommendations.push(`${imagesWithoutAlt} image(s) are missing alt text`);
    if (!hasViewport) recommendations.push("Add viewport meta tag for mobile friendliness");
    if (!hasCanonical) recommendations.push("Add canonical link tag to prevent duplicate content issues");

    return {
      url: url.toString(),
      title,
      meta_description: metaDescription,
      heading_structure: headingStructure.map((h: any) => `H${h.level}: ${h.text}`),
      image_alt_text: images > 0 ? [`${images} images found, ${imagesWithoutAlt} missing alt text`] : null,
      broken_links: null, // Cannot reliably detect broken links without crawling each one
      load_time: loadTime,
      mobile_friendly: mobileFriendly,
      technical_seo: JSON.stringify({
        has_viewport: hasViewport,
        has_canonical: hasCanonical,
        has_robots: hasRobots,
        has_open_graph: hasOpenGraph,
        images_count: images,
        images_without_alt: imagesWithoutAlt,
        links_count: links,
      }),
      content_recommendations: recommendations.length > 0 ? recommendations.join(". ") : null,
      overall_score: overallScore,
    };
  } catch (err: any) {
    if (err.statusCode) throw err;
    console.error("[seo-audit] upstream request failed:", err?.message || String(err));
    throw createError({ statusCode: 502, statusMessage: "The website could not be audited." });
  }
});