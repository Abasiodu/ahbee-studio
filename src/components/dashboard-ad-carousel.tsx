import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Megaphone } from "lucide-react";
import { listActiveAds } from "@/lib/advertisements";
import type { AdItem } from "@/components/ad-card";
import { Button } from "@/components/ui/button";

function safeDestination(value?: string | null) {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return /^https:\/\//i.test(value) ? value : null;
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

  if (loading || ads.length === 0) return null;

  const current = ads[index];
  const destination = safeDestination(current.link_url);
  const external = Boolean(destination?.startsWith("https://"));
  const move = (direction: -1 | 1) => setIndex((currentIndex) => (currentIndex + direction + ads.length) % ads.length);
  const content = (
    <>
      {current.image_url ? (
        <img src={current.image_url} alt="" className="aspect-[16/6] max-h-52 w-full rounded-xl object-cover sm:aspect-[16/5] sm:max-h-60" loading="lazy" />
      ) : (
        <div className="flex aspect-[16/5] max-h-52 w-full items-center justify-center rounded-xl bg-orange-500/10 text-orange-600 sm:max-h-60"><Megaphone className="size-10" /></div>
      )}
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-orange-700">Featured · Ahbee AI</p>
          <h2 className="mt-1 text-base font-semibold leading-snug sm:text-lg">{current.title}</h2>
          {current.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{current.description}</p>}
          {destination && <p className="mt-2 text-xs font-semibold text-orange-700">Explore promotion <span aria-hidden="true">↗</span></p>}
        </div>
        {current.price_label && <span className="shrink-0 rounded-full bg-orange-500/10 px-3 py-1 text-sm font-semibold text-orange-800">{current.price_label}</span>}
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
        <div key={current.id} className="animate-in fade-in duration-300" aria-live="polite">
          {destination ? <a href={destination} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer sponsored" : undefined} className="block rounded-xl outline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">{content}</a> : content}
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
