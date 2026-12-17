import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";
import { SiteMediaGallery } from "../../src/components/website/site-media-gallery";
import { WEBSITE_MEDIA_SLOTS, type WebsiteMediaUrls } from "../../src/lib/website-media";

const text = z.string().max(10000);
const color = z.string().regex(/^#[\da-f]{3}([\da-f]{3})?$/i).catch("#24374c");
export const publishedWebsite = z.object({
  id: z.string().uuid(),
  snapshot: z.object({
    name: z.string().trim().min(1).max(200),
    description: text,
    design: z.object({
      theme: z.object({ primary: color, accent: color, text: color, background: color, font: z.string().regex(/^[a-z ,'-]{1,120}$/i).catch("system-ui, sans-serif") }),
      nav: z.array(z.object({ label: text, pageId: text })),
      pages: z.array(z.object({ id: text, name: text, sections: z.array(z.object({
        type: z.string().regex(/^[a-z-]{1,30}$/), heading: text.optional(), subheading: text.optional(), body: text.optional(),
        items: z.array(text).optional(), buttonText: text.optional(), buttonLink: text.optional(), imageUrl: text.optional(),
      })) })).min(1),
      plugins: z.array(z.object({ id: text, enabled: z.boolean() })).optional(),
      mediaSlots: z.array(z.enum(WEBSITE_MEDIA_SLOTS)).optional(),
      contactEmail: text.optional(), whatsapp: text.optional(),
    }),
  }),
});

type Snapshot = z.infer<typeof publishedWebsite>["snapshot"];
const style = `*{box-sizing:border-box}body{margin:0;line-height:1.6;overflow-wrap:anywhere}a{color:inherit}header,footer{background:var(--primary);color:white}header>div{max-width:1150px;margin:auto;padding:1rem 1.5rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem}nav{display:flex;flex-wrap:wrap;gap:.5rem}nav a,.action{display:inline-block;padding:.45rem .8rem;border-radius:100px}nav a[aria-current],nav a:hover{background:#ffffff30}section{max-width:1100px;margin:auto;padding:clamp(1.4rem,5vw,4.25rem) clamp(1rem,4vw,2rem)}section.hero,section.cta{max-width:none;text-align:center;background:var(--primary);color:#fff}section.cta{background:var(--accent)}h1,h2{line-height:1.12;margin:0 0 .75em}h1{font-size:clamp(2.2rem,7vw,5rem)}h2{font-size:clamp(1.5rem,4vw,2.7rem)}p{max-width:70ch;margin:0 0 1rem;white-space:pre-line}.hero p,.cta p,footer p{margin-inline:auto}img,video{display:block;width:100%;max-height:440px;object-fit:contain;border-radius:1rem}.hero img{max-width:800px;margin:0 auto 1.5rem}.tiles,.site-media-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:1rem}.tile,details{padding:1rem;border:1px solid #80808050;border-radius:1rem;margin:0 0 .5rem}.action{background:#fff;color:#192639;font-weight:700;text-decoration:none;border:1px solid #29374535}.contact{display:flex;gap:.75rem;flex-wrap:wrap}footer{text-align:center;padding:2rem}a:focus-visible,summary:focus-visible{outline:3px solid #d0812e;outline-offset:3px}`;

function link(value?: string, image = false) {
  if (!value) return undefined;
  if (!image && /^#[a-z-]+$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : undefined;
  } catch { return undefined; }
}

export function renderWebsite(snapshot: Snapshot, pageIndex: number, canonical: URL, basePath: string, urls: WebsiteMediaUrls) {
  const { name, description, design } = snapshot;
  const page = design.pages[pageIndex];
  const title = pageIndex ? `${page.name} | ${name}` : name;
  const pageHref = (index: number) => index ? `${basePath}?page=${index + 1}` : basePath;
  const email = z.string().email().safeParse(design.contactEmail).data;
  const whatsapp = design.whatsapp?.replace(/\D/g, "");
  const enabled = (id: string) => design.plugins?.find((plugin) => plugin.id === id)?.enabled ?? true;
  const image = !pageIndex && WEBSITE_MEDIA_SLOTS.find((slot) => slot.startsWith("image") && urls[slot]);
  return "<!doctype html>" + renderToStaticMarkup(<html lang="en">
    <head>
      <meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title}</title><meta name="description" content={description} /><link rel="canonical" href={canonical.href} />
      <meta property="og:type" content="website" /><meta property="og:title" content={title} /><meta property="og:description" content={description} /><meta property="og:url" content={canonical.href} />
      {image && <meta property="og:image" content={new URL(`${basePath}/media/${image}`, canonical).href} />}
      <meta name="twitter:card" content={image ? "summary_large_image" : "summary"} /><style>{style}</style>
    </head>
    <body style={{ "--primary": design.theme.primary, "--accent": design.theme.accent, background: design.theme.background, color: design.theme.text, fontFamily: design.theme.font } as React.CSSProperties}>
      <header><div><strong>{name}</strong><nav aria-label="Website navigation">{design.nav.map((entry, index) => {
        const target = design.pages.findIndex((item) => item.id === entry.pageId);
        return target < 0 ? null : <a key={index} href={pageHref(target)} aria-current={target === pageIndex ? "page" : undefined}>{entry.label}</a>;
      })}</nav></div></header>
      <main>
        {!page.sections.some((section) => section.type === "hero") && <section className="hero"><h1>{page.name}</h1></section>}
        {page.sections.map((section, index) => {
          if ((section.type === "faq" || section.type === "testimonials") && !enabled(section.type)) return null;
          const Heading = section.type === "hero" ? "h1" : "h2";
          const imageUrl = link(section.imageUrl, true);
          const buttonUrl = link(section.buttonLink);
          return <section key={index} id={section.type} className={section.type}>
            {imageUrl && <img src={imageUrl} loading="lazy" decoding="async" alt="" />}
            <Heading>{section.heading || page.name}</Heading>
            {section.subheading && <p>{section.subheading}</p>}{section.body && <p>{section.body}</p>}
            {section.items?.length ? section.type === "faq" ? section.items.map((item, i) => {
              const q = item.indexOf("?");
              return <details key={i}><summary>{q < 0 ? item : item.slice(0, q + 1)}</summary>{q >= 0 && <p>{item.slice(q + 1).trim()}</p>}</details>;
            }) : <div className="tiles">{section.items.map((item, i) => section.type === "testimonials" ? <blockquote className="tile" key={i}>{item}</blockquote> : <p className="tile" key={i}>{item}</p>)}</div> : null}
            {section.buttonText && buttonUrl && <a className="action" href={buttonUrl}>{section.buttonText}</a>}
            {section.type === "contact" && <div className="contact">{email && <a className="action" href={`mailto:${email}`}>{section.buttonText || "Email us"}</a>}{whatsapp && enabled("whatsapp") && <a className="action" href={`https://wa.me/${whatsapp}`}>Chat on WhatsApp</a>}</div>}
          </section>;
        })}
        {!pageIndex && <SiteMediaGallery slots={design.mediaSlots} urls={urls} />}
      </main>
      <footer><p>{name} · Built with Ahbee AI</p>{email && <a href={`mailto:${email}`}>{email}</a>}</footer>
    </body>
  </html>);
}
