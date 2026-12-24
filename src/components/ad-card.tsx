"use client";

import { Megaphone, ArrowUpRight, Mail, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { phoneHref, type AdContacts } from "@/lib/ad-contacts";
import {
  WhatsAppIcon,
  InstagramIcon,
  FacebookIcon,
  TikTokIcon,
  XIcon,
} from "@/components/brand-icons";

export interface AdItem extends AdContacts {
  id: string;
  title: string;
  kind?: string | null;
  description?: string | null;
  image_url?: string | null;
  media_url?: string | null;
  media_type?: "image" | "video";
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

const safeHttp = (url?: string | null) =>
  url && /^https?:\/\//i.test(url) ? url : null;

interface ContactButton {
  key: string;
  href: string;
  label: string;
  icon: React.ReactNode;
  primary?: boolean;
}

/**
 * Sponsored card shown between blocks of text, in the same spirit as the
 * ads people now see inside chat answers. Always labelled clearly.
 *
 * If the seller added contact details, the card shows tappable buttons:
 * WhatsApp chat first, then social profiles, email and phone. The card
 * body still links to the seller's website when one is provided.
 */
export function AdCard({ ad, className }: { ad: AdItem; className?: string }) {
  const kindLabel = KIND_LABELS[ad.kind || "product"] || "Sponsored";
  const href = safeHttp(ad.link_url);

  const contacts: ContactButton[] = [];
  const whatsapp = safeHttp(ad.whatsapp_url);
  if (whatsapp) {
    contacts.push({
      key: "whatsapp",
      href: whatsapp,
      label: "Chat on WhatsApp",
      icon: <WhatsAppIcon className="h-4 w-4" />,
      primary: true,
    });
  }
  const instagram = safeHttp(ad.instagram_url);
  if (instagram) {
    contacts.push({
      key: "instagram",
      href: instagram,
      label: "Instagram",
      icon: <InstagramIcon className="h-4 w-4" />,
    });
  }
  const facebook = safeHttp(ad.facebook_url);
  if (facebook) {
    contacts.push({
      key: "facebook",
      href: facebook,
      label: "Facebook",
      icon: <FacebookIcon className="h-4 w-4" />,
    });
  }
  const tiktok = safeHttp(ad.tiktok_url);
  if (tiktok) {
    contacts.push({
      key: "tiktok",
      href: tiktok,
      label: "TikTok",
      icon: <TikTokIcon className="h-4 w-4" />,
    });
  }
  const x = safeHttp(ad.x_url);
  if (x) {
    contacts.push({
      key: "x",
      href: x,
      label: "X",
      icon: <XIcon className="h-4 w-4" />,
    });
  }
  if (ad.email) {
    contacts.push({
      key: "email",
      href: `mailto:${ad.email}`,
      label: "Email",
      icon: <Mail className="h-4 w-4" />,
    });
  }
  const tel = phoneHref(ad.phone);
  if (tel) {
    contacts.push({
      key: "phone",
      href: tel,
      label: "Call",
      icon: <Phone className="h-4 w-4" />,
    });
  }

  const inner = (
    <>
      <div className="flex items-start gap-3">
        {(ad.media_url || ad.image_url) ? (
          ad.media_type === "video" ? (
            <video src={ad.media_url || ad.image_url || undefined} className="h-14 w-14 shrink-0 rounded-xl object-cover" muted playsInline controls preload="metadata" aria-label={`${ad.title} advertisement video`} />
          ) : (
            <img src={ad.media_url || ad.image_url || undefined} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" loading="lazy" />
          )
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

      {contacts.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-orange-500/15 pt-3">
          {contacts.map((c) =>
            c.primary ? (
              <a
                key={c.key}
                href={c.href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1eb856]"
              >
                {c.icon}
                {c.label}
              </a>
            ) : (
              <a
                key={c.key}
                href={c.href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={(e) => e.stopPropagation()}
                aria-label={c.label}
                title={c.label}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-orange-500/30 bg-background text-orange-700 transition hover:border-orange-500/60 hover:bg-orange-500/10 dark:text-orange-300"
              >
                {c.icon}
              </a>
            )
          )}
        </div>
      )}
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
