import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUser } from "../../utils/gsc";
import { requirePlan } from "../../utils/plans";

export default defineHandler(async (event) => {
  // SEO audits (incl. visibility analysis + improvement recommendations)
  // are Business Pro only — enforced here regardless of the frontend.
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
    if (!url.protocol.startsWith("http")) {
      throw new Error("Invalid protocol");
    }
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid URL format",
    });
  }

  try {
    const startTime = Date.now();
    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "Ahbee AI SEO Audit Bot/1.0",
      },
    });

    if (!response.ok) {
      throw createError({
        statusCode: response.status,
        statusMessage: `Failed to fetch website: ${response.statusText}`,
      });
    }

    const html = await response.text();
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
    throw createError({
      statusCode: 500,
      statusMessage: err.message || "Failed to perform SEO audit",
    });
  }
});