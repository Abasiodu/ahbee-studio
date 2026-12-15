"use client";

import { Megaphone, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AdItem {
  id: string;
  title: string;
  kind?: string | null;
  description?: string | null;
  image_url?: string | null;
  link_url?: string | null;
  price_label?: string | null;
  category?: string | null;
}

const KIND_LABELS: Record<string, string> = {
  product: "Product",
  service: "Service",
  brand: "Brand",
  business: "Business",
  event: "Event",
  offer: "Offer",
};

/**
 * Sponsored card shown between blocks of text, in the same spirit as the
 * ads people now see inside chat answers. Always labelled clearly.
 */
export function AdCard({ ad, className }: { ad: AdItem; className?: string }) {
  const kindLabel = KIND_LABELS[ad.kind || "product"] || "Sponsored";
  const href = ad.link_url && /^https?:\/\//i.test(ad.link_url) ? ad.link_url : null;

  const inner = (
    <>
      <div className="flex items-start gap-3">
        {ad.image_url ? (
          <img
            src={ad.image_url}
            alt=""
            className="h-14 w-14 shrink-0 rounded-xl object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-600">
            <Megaphone className="h-6 w-6" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-300">
              Sponsored · {kindLabel}
            </span>
            {ad.category && (
              <span className="text-[11px] text-muted-foreground">{ad.category}</span>
            )}
          </div>
          <p className="mt-1.5 font-semibold leading-snug">{ad.title}</p>
          {ad.description && (
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{ad.description}</p>
          )}
          <div className="mt-2 flex items-center gap-3">
            {ad.price_label && (
              <span className="text-sm font-bold text-orange-600">{ad.price_label}</span>
            )}
            {href && (
              <span className="inline-flex items-center gap-1 text-sm font-medium text-orange-600">
                View details <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
        </div>
      </div>
    </>
  );

  const classes = cn(
    "block rounded-2xl border border-orange-500/25 bg-orange-500/[0.04] p-4 transition-colors",
    href && "hover:border-orange-500/50 hover:bg-orange-500/[0.07]",
    className
  );

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer sponsored" className={classes}>
        {inner}
      </a>
    );
  }
  return <div className={classes}>{inner}</div>;
}
