import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Megaphone } from "lucide-react";
import { listActiveAds } from "@/lib/advertisements";
import { normalizeWhatsAppUrl } from "@/lib/ad-contacts";
import type { AdItem } from "@/components/ad-card";
import { Button } from "@/components/ui/button";

function safeDestination(value?: string | null) {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function safeWhatsAppDestination(value?: string | null) {
  const normalized = normalizeWhatsAppUrl(value);
  if (!normalized) return null;
  if (/^https:\/\/wa\.me\/\d{7,15}$/.test(normalized)) return normalized;
  try {
    const url = new URL(normalized);
    return url.protocol === "https:" && url.hostname === "chat.whatsapp.com" && url.pathname.length > 1 ? url.href : null;
  } catch {
    return null;
  }
}

export function DashboardAdCarousel() {
  const [ads, setAds] = useState<AdItem[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void listActiveAds(20).then((rows) => {
      if (active) setAds(rows);
    }).catch(() => {
      if (active) setAds([]);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (ads.length < 2 || paused) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % ads.length), 6000);
    return () => window.clearInterval(timer);
  }, [ads.length, paused]);

  if (loading) {
    return (
      <section aria-label="Featured advertisements" className="rounded-2xl border border-orange-500/20 bg-card p-3 shadow-sm sm:p-4">
        <div className="aspect-[16/9] w-full rounded-xl bg-muted/20" />
        <div className="mt-3 min-h-32" />
        <div className="mt-3 min-h-10" />
      </section>
    );
  }
  if (ads.length === 0) return null;

  const current = ads[index];
  const destination = safeDestination(current.link_url);
  const external = Boolean(destination?.startsWith("https://"));
  const whatsapp = safeWhatsAppDestination(current.whatsapp_url);
  const move = (direction: -1 | 1) => setIndex((currentIndex) => (currentIndex + direction + ads.length) % ads.length);
  const content = (
    <>
      {current.image_url ? (
        <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-muted/20">
          <img src={current.image_url} alt="" className="block h-full w-full object-contain" loading="lazy" />
        </div>
      ) : (
        <div className="flex aspect-[16/9] w-full items-center justify-center rounded-xl bg-orange-500/10 text-orange-600"><Megaphone className="size-10" /></div>
      )}
      <div className="mt-3 flex min-h-32 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-orange-700">Featured · Ahbee AI</p>
          <h2 className="mt-1 line-clamp-2 text-base font-semibold leading-snug sm:text-lg">{current.title}</h2>
          <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted-foreground">{current.description || " "}</p>
          <p className="mt-2 text-xs font-semibold text-orange-700">{destination ? <>Explore promotion <span aria-hidden="true">↗</span></> : " "}</p>
        </div>
        <span className="shrink-0 rounded-full bg-orange-500/10 px-3 py-1 text-sm font-semibold text-orange-800">{current.price_label || " "}</span>
      </div>
    </>
  );

  return (
    <section aria-label="Featured advertisements" aria-roledescription="carousel" className="overflow-hidden rounded-2xl border border-orange-500/20 bg-card p-3 shadow-sm sm:p-4" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }} onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
      const start = touchStart.current;
      const end = event.changedTouches[0]?.clientX;
      touchStart.current = null;
      if (start !== null && end !== undefined && Math.abs(start - end) > 40 && ads.length > 1) move(end < start ? 1 : -1);
    }}>
      <div className="relative">
        <div aria-live="polite">
          {destination ? <a href={destination} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer sponsored" : undefined} className="block rounded-xl outline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">{content}</a> : content}
          <div className="mt-3 flex min-h-10 items-center">{whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#25D366] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1eb856] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#168a43]">Chat with advertiser on WhatsApp</a>}</div>
        </div>
        {ads.length > 1 && <>
          <Button type="button" variant="secondary" size="icon" aria-label="Previous advertisement" onClick={() => move(-1)} className="absolute left-2 top-1/3 size-9 rounded-full bg-background/95 shadow-md"><ArrowLeft className="size-4" /></Button>
          <Button type="button" variant="secondary" size="icon" aria-label="Next advertisement" onClick={() => move(1)} className="absolute right-2 top-1/3 size-9 rounded-full bg-background/95 shadow-md"><ArrowRight className="size-4" /></Button>
          <div className="mt-3 flex justify-center gap-1.5" aria-label={`Advertisement ${index + 1} of ${ads.length}`}>
            {ads.map((ad, adIndex) => <button key={ad.id} type="button" aria-label={`Show advertisement ${adIndex + 1}`} aria-current={index === adIndex ? "true" : undefined} onClick={() => setIndex(adIndex)} className={`h-2 rounded-full transition-all ${index === adIndex ? "w-6 bg-orange-600" : "w-2 bg-orange-600/25 hover:bg-orange-600/50"}`} />)}
          </div>
        </>}
      </div>
    </section>
  );
}

export default DashboardAdCarousel;
