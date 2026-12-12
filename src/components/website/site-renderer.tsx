"use client";

import { useState } from "react";
import type { SiteDesign, SitePage, SiteSection } from "@/lib/website-templates";
import { cn } from "@/lib/utils";

interface SiteRendererProps {
  design: SiteDesign;
  siteName: string;
  previewMode?: "desktop" | "mobile";
  interactive?: boolean;
}

export function SiteRenderer({
  design,
  siteName,
  previewMode = "desktop",
  interactive = false,
}: SiteRendererProps) {
  const [activePageId, setActivePageId] = useState<string>(design.pages[0]?.id || "");
  const page: SitePage | undefined =
    design.pages.find((p) => p.id === activePageId) || design.pages[0];

  if (!page) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 bg-white">
        This website has no pages yet.
      </div>
    );
  }

  const theme = design.theme;
  const isMobile = previewMode === "mobile";

  const goToPage = (pageId: string) => {
    if (interactive) setActivePageId(pageId);
  };

  const handleAnchor = (link?: string) => {
    if (!link || !interactive) return;
    if (link.startsWith("#")) {
      const target = link.slice(1);
      const el = document.getElementById(`site-section-${target}`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div
      className={cn("mx-auto w-full bg-white shadow-xl border border-gray-200 overflow-hidden transition-all")}
      style={{
        maxWidth: isMobile ? 390 : 1100,
        color: theme.text,
        fontFamily: theme.font,
      }}
    >
      {/* Nav */}
      <header
        className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sticky top-0 z-10"
        style={{ backgroundColor: theme.primary, color: "#FFFFFF" }}
      >
        <span className={cn("font-bold truncate", isMobile ? "text-base" : "text-lg")}>
          {siteName || "My Website"}
        </span>
        <nav className="flex items-center gap-1 sm:gap-2 flex-wrap justify-end">
          {design.nav.map((item) => (
            <button
              key={item.pageId}
              onClick={() => goToPage(item.pageId)}
              className={cn(
                "px-2.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors",
                page.id === item.pageId ? "bg-white/20" : "hover:bg-white/10"
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Page sections */}
      <div style={{ backgroundColor: theme.background }}>
        {page.sections.map((section) => (
          <SectionBlock
            key={section.id}
            section={section}
            theme={theme}
            isMobile={isMobile}
            onAnchor={handleAnchor}
          />
        ))}
      </div>

      {/* Footer */}
      <footer
        className="px-6 py-6 text-center text-xs"
        style={{ backgroundColor: theme.primary, color: "#FFFFFF" }}
      >
        <p className="font-semibold text-sm mb-1">{siteName || "My Website"}</p>
        <p className="opacity-80">
          Built with Ahbee AI &copy; {new Date().getFullYear()}
          {design.contactEmail ? ` · ${design.contactEmail}` : ""}
        </p>
      </footer>

      {/* WhatsApp floating button */}
      {design.whatsapp && (
        <a
          href={`https://wa.me/${design.whatsapp.replace(/[^0-9]/g, "")}`}
          target="_blank"
          rel="noreferrer"
          className="fixed bottom-5 right-5 z-20 flex h-12 w-12 items-center justify-center rounded-full bg-green-500 text-white shadow-lg hover:bg-green-600 transition-colors"
          aria-label="Chat on WhatsApp"
          title="Chat on WhatsApp"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
        </a>
      )}
    </div>
  );
}

function SectionBlock({
  section,
  theme,
  isMobile,
  onAnchor,
}: {
  section: SiteSection;
  theme: SiteDesign["theme"];
  isMobile: boolean;
  onAnchor: (link?: string) => void;
}) {
  const pad = isMobile ? "px-4 py-8" : "px-8 py-14";
  const h1 = isMobile ? "text-3xl" : "text-4xl sm:text-5xl";
  const h2 = isMobile ? "text-2xl" : "text-3xl";

  const button = section.buttonText ? (
    <button
      onClick={() => onAnchor(section.buttonLink)}
      className="inline-block rounded-lg px-6 py-3 font-semibold text-white shadow transition-transform hover:scale-[1.02]"
      style={{ backgroundColor: theme.accent }}
    >
      {section.buttonText}
    </button>
  ) : null;

  switch (section.type) {
    case "hero":
      return (
        <section
          id={`site-section-${section.type}`}
          className={cn(pad, "text-center")}
          style={{ backgroundColor: theme.primary, color: "#FFFFFF" }}
        >
          {section.imageUrl && (
            <img
              src={section.imageUrl}
              alt=""
              className="mx-auto mb-6 max-h-64 w-full max-w-2xl rounded-xl object-cover"
            />
          )}
          <h1 className={cn(h1, "font-bold leading-tight mb-4")}>{section.heading}</h1>
          {section.subheading && (
            <p className="text-base sm:text-lg opacity-90 max-w-2xl mx-auto mb-6">
              {section.subheading}
            </p>
          )}
          {button}
        </section>
      );

    case "about":
      return (
        <section id={`site-section-${section.type}`} className={cn(pad, "max-w-3xl mx-auto")}>
          <h2 className={cn(h2, "font-bold mb-4")} style={{ color: theme.primary }}>
            {section.heading}
          </h2>
          {section.body && (
            <div className="space-y-3 text-sm sm:text-base leading-relaxed opacity-90">
              {section.body.split("\n\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          )}
          {section.imageUrl && (
            <img
              src={section.imageUrl}
              alt=""
              className="mt-6 w-full rounded-xl object-cover max-h-80"
            />
          )}
        </section>
      );

    case "services":
    case "portfolio":
      return (
        <section id={`site-section-${section.type}`} className={cn(pad, "max-w-5xl mx-auto")}>
          <h2 className={cn(h2, "font-bold mb-6 text-center")} style={{ color: theme.primary }}>
            {section.heading}
          </h2>
          {section.subheading && (
            <p className="text-center opacity-80 mb-6 max-w-2xl mx-auto">{section.subheading}</p>
          )}
          <div className={cn("grid gap-4", isMobile ? "grid-cols-1" : "grid-cols-2 lg:grid-cols-4")}>
            {(section.items || []).map((item, i) => (
              <div
                key={i}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div
                  className="mb-3 h-9 w-9 rounded-lg flex items-center justify-center text-white font-bold text-sm"
                  style={{ backgroundColor: theme.accent }}
                >
                  {i + 1}
                </div>
                <p className="font-medium text-sm sm:text-base">{item}</p>
              </div>
            ))}
          </div>
          {section.items?.length === 0 && (
            <p className="text-center text-sm opacity-60">No items yet.</p>
          )}
        </section>
      );

    case "testimonials":
      return (
        <section id={`site-section-${section.type}`} className={cn(pad, "max-w-4xl mx-auto")}>
          <h2 className={cn(h2, "font-bold mb-6 text-center")} style={{ color: theme.primary }}>
            {section.heading}
          </h2>
          <div className={cn("grid gap-4", isMobile ? "grid-cols-1" : "grid-cols-2")}>
            {(section.items || []).map((item, i) => (
              <blockquote
                key={i}
                className="rounded-xl border-l-4 bg-white p-5 shadow-sm text-sm sm:text-base italic"
                style={{ borderColor: theme.accent }}
              >
                {item}
              </blockquote>
            ))}
          </div>
        </section>
      );

    case "faq":
      return (
        <section id={`site-section-${section.type}`} className={cn(pad, "max-w-3xl mx-auto")}>
          <h2 className={cn(h2, "font-bold mb-6")} style={{ color: theme.primary }}>
            {section.heading}
          </h2>
          <div className="space-y-3">
            {(section.items || []).map((item, i) => (
              <details key={i} className="rounded-lg border border-gray-200 bg-white p-4">
                <summary className="cursor-pointer font-medium text-sm sm:text-base">
                  {item.split("—")[0]?.trim() || item}
                </summary>
                {item.includes("—") && (
                  <p className="mt-2 text-sm opacity-80">{item.split("—").slice(1).join("—").trim()}</p>
                )}
              </details>
            ))}
          </div>
        </section>
      );

    case "cta":
      return (
        <section
          id={`site-section-${section.type}`}
          className={cn(pad, "text-center")}
          style={{ backgroundColor: theme.accent, color: "#FFFFFF" }}
        >
          <h2 className={cn(h2, "font-bold mb-3")}>{section.heading}</h2>
          {section.subheading && <p className="opacity-90 mb-6 max-w-xl mx-auto">{section.subheading}</p>}
          {section.buttonText && (
            <button
              onClick={() => onAnchor(section.buttonLink)}
              className="inline-block rounded-lg bg-white px-6 py-3 font-semibold shadow transition-transform hover:scale-[1.02]"
              style={{ color: theme.accent }}
            >
              {section.buttonText}
            </button>
          )}
        </section>
      );

    case "contact":
      return (
        <section id={`site-section-${section.type}`} className={cn(pad, "max-w-2xl mx-auto")}>
          <h2 className={cn(h2, "font-bold mb-2 text-center")} style={{ color: theme.primary }}>
            {section.heading}
          </h2>
          {section.subheading && (
            <p className="text-center opacity-80 mb-6">{section.subheading}</p>
          )}
          <form
            className="space-y-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
            onSubmit={(e) => e.preventDefault()}
          >
            <div className={cn("grid gap-3", isMobile ? "grid-cols-1" : "grid-cols-2")}>
              <input
                required
                placeholder="Your name"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
              <input
                required
                type="email"
                placeholder="Email address"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </div>
            <input
              placeholder="Phone (optional)"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
            />
            <textarea
              required
              placeholder="How can we help?"
              rows={4}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-lg px-6 py-3 font-semibold text-white"
              style={{ backgroundColor: theme.accent }}
            >
              {section.buttonText || "Send message"}
            </button>
            <p className="text-[11px] text-gray-400 text-center">
              Demo form — connect a form service when you publish to receive submissions.
            </p>
          </form>
        </section>
      );

    default:
      return null;
  }
}
