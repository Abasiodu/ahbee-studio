import { WEBSITE_MEDIA_SLOTS, type WebsiteMediaSlot, type WebsiteMediaUrls } from "@/lib/website-media";

export function SiteMediaGallery({ slots, urls }: { slots?: WebsiteMediaSlot[]; urls?: WebsiteMediaUrls }) {
  const visible = WEBSITE_MEDIA_SLOTS.filter((slot) => slots?.includes(slot) && urls?.[slot]);
  if (!visible.length) return null;
  return <section className="site-media-grid grid grid-cols-1 gap-4 px-6 py-8 sm:grid-cols-2" aria-label="Website media">
    {visible.map((slot) => slot.startsWith("image")
      ? <img className="max-h-96 w-full rounded-xl object-contain" key={slot} src={urls?.[slot]} alt={`Gallery image ${slot.split("-")[1]}`} loading="lazy" decoding="async" />
      : <video className="max-h-96 w-full rounded-xl" key={slot} src={urls?.[slot]} controls playsInline preload="metadata" />)}
  </section>;
}
