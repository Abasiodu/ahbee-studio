export type SiteSectionType =
  | "hero"
  | "about"
  | "services"
  | "portfolio"
  | "testimonials"
  | "faq"
  | "contact"
  | "cta";

export interface SiteSection {
  id: string;
  type: SiteSectionType;
  heading: string;
  subheading?: string;
  body?: string;
  buttonText?: string;
  buttonLink?: string;
  imageUrl?: string;
  items?: string[];
}

export interface SitePage {
  id: string;
  name: string;
  slug: string;
  sections: SiteSection[];
}

export interface SiteDesign {
  version: 1;
  theme: {
    primary: string;
    accent: string;
    background: string;
    text: string;
    font: string;
  };
  nav: { label: string; pageId: string }[];
  pages: SitePage[];
  whatsapp?: string;
  contactEmail?: string;
}

export interface WebsiteTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  palette: { primary: string; accent: string; background: string };
  design: SiteDesign;
}

let counter = 0;
function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

function sec(
  type: SiteSectionType,
  heading: string,
  extra: Partial<SiteSection> = {}
): SiteSection {
  return { id: uid(type), type, heading, ...extra };
}

function page(name: string, slug: string, sections: SiteSection[]): SitePage {
  return { id: uid("page"), name, slug, sections };
}

function design(
  theme: SiteDesign["theme"],
  pages: SitePage[],
  navLabels: string[],
  extra: Partial<SiteDesign> = {}
): SiteDesign {
  return {
    version: 1,
    theme,
    pages,
    nav: pages
      .filter((p) => navLabels.includes(p.name))
      .map((p) => ({ label: p.name, pageId: p.id })),
    ...extra,
  };
}

const FONT_SANS = "Inter, system-ui, sans-serif";
const FONT_SERIF = "Georgia, 'Times New Roman', serif";

export const templateCategories = [
  "All",
  "Business",
  "Agency",
  "Portfolio",
  "Restaurant",
  "Beauty",
  "Consulting",
  "Construction",
  "Store",
  "Personal Brand",
  "Landing Page",
];

export const websiteTemplates: WebsiteTemplate[] = [
  {
    id: "agency-navy",
    name: "Agency Navy",
    category: "Agency",
    description:
      "A bold digital marketing agency site with services, portfolio and results-focused sections.",
    palette: { primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF" },
    design: design(
      { primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "We grow brands that people remember", {
            subheading: "Strategy, creative and media under one roof.",
            buttonText: "Start a project",
            buttonLink: "#contact",
          }),
          sec("services", "What we do", {
            items: ["Brand Strategy", "Social Media", "SEO & Content", "Paid Advertising"],
          }),
          sec("portfolio", "Selected work", {
            items: ["Fintech rebrand — +212% leads", "E-commerce growth — 4.1x ROAS", "Restaurant launch — sold out weekends"],
          }),
          sec("testimonials", "Clients say", {
            items: [
              "\"Ahbee rebuilt our funnel and enquiries doubled in a quarter.\" — Sarah M., Founder",
              "\"The clearest reporting we've ever had from an agency.\" — David K., Director",
            ],
          }),
          sec("cta", "Ready to grow?", {
            subheading: "Book a free strategy call today.",
            buttonText: "Book a call",
            buttonLink: "#contact",
          }),
        ]),
        page("About", "about", [
          sec("about", "About the agency", {
            body: "A small senior team of strategists, designers and media buyers. No account-manager telephone games — you talk to the people doing the work.",
          }),
        ]),
        page("Contact", "contact", [
          sec("contact", "Let's talk", {
            subheading: "Tell us about your goals and we'll reply within one business day.",
          }),
        ]),
      ],
      ["Home", "About", "Contact"]
    ),
  },
  {
    id: "business-classic",
    name: "Business Classic",
    category: "Business",
    description:
      "A clean, trustworthy company website for established businesses and professional services.",
    palette: { primary: "#1E3A8A", accent: "#2563EB", background: "#F8FAFC" },
    design: design(
      { primary: "#1E3A8A", accent: "#2563EB", background: "#F8FAFC", text: "#1F2937", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "Reliable service, done properly", {
            subheading: "Trusted by local businesses for over a decade.",
            buttonText: "Get a quote",
            buttonLink: "#contact",
          }),
          sec("about", "About us", {
            body: "We help companies run smoothly with dependable service, clear pricing and friendly support.",
          }),
          sec("services", "Our services", {
            items: ["Consultations", "Maintenance plans", "Support contracts", "Project delivery"],
          }),
          sec("faq", "Common questions", {
            items: [
              "How fast do you respond? — Within one business day.",
              "Do you offer contracts? — Yes, monthly rolling plans available.",
            ],
          }),
        ]),
        page("Contact", "contact", [
          sec("contact", "Contact us", { subheading: "We reply within one business day." }),
        ]),
      ],
      ["Home", "Contact"]
    ),
  },
  {
    id: "portfolio-minimal",
    name: "Portfolio Minimal",
    category: "Portfolio",
    description:
      "A minimal portfolio for designers, photographers and creatives who let the work speak.",
    palette: { primary: "#111827", accent: "#F97316", background: "#FFFFFF" },
    design: design(
      { primary: "#111827", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "Alex Morgan — Visual Designer", {
            subheading: "Brand and digital design for ambitious teams.",
            buttonText: "View work",
            buttonLink: "#work",
          }),
          sec("portfolio", "Selected work", {
            items: ["Editorial redesign", "Mobile app UI", "Brand identity system", "Photography series"],
          }),
          sec("about", "About", {
            body: "Eight years designing for startups and studios across three continents.",
          }),
          sec("contact", "Work with me", { subheading: "Currently booking new projects." }),
        ]),
      ],
      ["Home"]
    ),
  },
  {
    id: "restaurant-warm",
    name: "Restaurant Warm",
    category: "Restaurant",
    description:
      "A warm, appetising restaurant site with menu highlights, story and easy reservations.",
    palette: { primary: "#7C2D12", accent: "#F97316", background: "#FFF7ED" },
    design: design(
      { primary: "#7C2D12", accent: "#F97316", background: "#FFF7ED", text: "#431407", font: FONT_SERIF },
      [
        page("Home", "home", [
          sec("hero", "Fire-kissed flavours, made fresh daily", {
            subheading: "Wood-fired kitchen and seasonal menu in the heart of town.",
            buttonText: "Book a table",
            buttonLink: "#contact",
          }),
          sec("about", "Our story", {
            body: "Family-run since 2012. Every dish starts in our garden and ends over open flame.",
          }),
          sec("services", "Chef's favourites", {
            items: ["Charred corn ribs", "Slow-smoked brisket", "Garden greens salad", "Burnt Basque cheesecake"],
          }),
          sec("testimonials", "Guests love us", {
            items: ["\"Best meal we've had all year.\" — Priya", "\"Book ahead — it fills up fast.\" — Tom"],
          }),
          sec("contact", "Reservations", { subheading: "Open Tue–Sun, 11am–10pm." }),
        ]),
      ],
      ["Home"]
    ),
  },
  {
    id: "beauty-elegant",
    name: "Beauty Elegant",
    category: "Beauty",
    description:
      "An elegant salon and beauty studio site with services, pricing highlights and booking.",
    palette: { primary: "#831843", accent: "#EC4899", background: "#FDF2F8" },
    design: design(
      { primary: "#831843", accent: "#EC4899", background: "#FDF2F8", text: "#500724", font: FONT_SERIF },
      [
        page("Home", "home", [
          sec("hero", "Look radiant, feel unstoppable", {
            subheading: "Hair, skin and beauty treatments by certified specialists.",
            buttonText: "Book now",
            buttonLink: "#contact",
          }),
          sec("services", "Treatments", {
            items: ["Signature haircut & style", "Balayage colour", "Glow facial", "Bridal packages"],
          }),
          sec("testimonials", "Happy clients", {
            items: ["\"My hair has never looked better.\" — Lena", "\"So relaxing, and the results last.\" — Aisha"],
          }),
          sec("contact", "Book your visit", { subheading: "Walk-ins welcome, appointments preferred." }),
        ]),
      ],
      ["Home"]
    ),
  },
  {
    id: "consulting-pro",
    name: "Consulting Pro",
    category: "Consulting",
    description:
      "A credible consulting firm site with expertise areas, process and enquiry capture.",
    palette: { primary: "#0F172A", accent: "#F97316", background: "#FFFFFF" },
    design: design(
      { primary: "#0F172A", accent: "#F97316", background: "#FFFFFF", text: "#0F172A", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "Clarity for complex decisions", {
            subheading: "Strategy and operations consulting for growing companies.",
            buttonText: "Request a consultation",
            buttonLink: "#contact",
          }),
          sec("services", "Areas of expertise", {
            items: ["Growth strategy", "Operations improvement", "Market entry", "Leadership coaching"],
          }),
          sec("about", "How we work", {
            body: "Fixed-scope engagements, weekly working sessions and measurable outcomes — no 200-page decks.",
          }),
          sec("faq", "Questions", {
            items: [
              "Engagement length? — Most projects run 6–12 weeks.",
              "Pricing? — Fixed fee agreed upfront.",
            ],
          }),
          sec("contact", "Start the conversation", { subheading: "Confidential and without obligation." }),
        ]),
        page("Contact", "contact", [
          sec("contact", "Contact", { subheading: "We reply within one business day." }),
        ]),
      ],
      ["Home", "Contact"]
    ),
  },
  {
    id: "construction-solid",
    name: "Construction Solid",
    category: "Construction",
    description:
      "A sturdy construction company site showcasing projects, services and quote requests.",
    palette: { primary: "#1E3A8A", accent: "#F59E0B", background: "#F8FAFC" },
    design: design(
      { primary: "#1E3A8A", accent: "#F59E0B", background: "#F8FAFC", text: "#111827", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "Built right, built to last", {
            subheading: "Residential and commercial construction, delivered on schedule.",
            buttonText: "Get a free quote",
            buttonLink: "#contact",
          }),
          sec("services", "What we build", {
            items: ["New homes", "Renovations", "Commercial fit-outs", "Extensions"],
          }),
          sec("portfolio", "Recent projects", {
            items: ["Riverside family home — completed 2025", "Office fit-out, 400m²", "Heritage restoration"],
          }),
          sec("testimonials", "Clients", {
            items: ["\"On time and on budget. Rare and appreciated.\" — Mark D."],
          }),
          sec("contact", "Request a quote", { subheading: "Free site visits within 25km." }),
        ]),
      ],
      ["Home"]
    ),
  },
  {
    id: "store-bright",
    name: "Store Bright",
    category: "Store",
    description:
      "A bright online store front with featured products and a strong call to shop.",
    palette: { primary: "#065F46", accent: "#F97316", background: "#FFFFFF" },
    design: design(
      { primary: "#065F46", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "Everyday essentials, beautifully made", {
            subheading: "Free delivery over $50. 30-day easy returns.",
            buttonText: "Shop bestsellers",
            buttonLink: "#contact",
          }),
          sec("services", "Featured products", {
            items: ["Everyday carry tote", "Stoneware mug set", "Linen throw", "Desk organiser"],
          }),
          sec("about", "Why shop with us", {
            body: "Small-batch quality, plastic-free packaging and support from real humans.",
          }),
          sec("faq", "Shopping questions", {
            items: [
              "Delivery time? — 2–4 business days.",
              "Returns? — Free within 30 days.",
            ],
          }),
          sec("contact", "Need help?", { subheading: "We reply within one business day." }),
        ]),
      ],
      ["Home"]
    ),
  },
  {
    id: "personal-brand",
    name: "Personal Brand",
    category: "Personal Brand",
    description:
      "A personal brand and speaker site with bio, topics, testimonials and booking.",
    palette: { primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF" },
    design: design(
      { primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SERIF },
      [
        page("Home", "home", [
          sec("hero", "Jane Cooper — Speaker & Author", {
            subheading: "Keynotes on leadership, creativity and calm productivity.",
            buttonText: "Book Jane to speak",
            buttonLink: "#contact",
          }),
          sec("about", "About Jane", {
            body: "Former COO turned speaker. Jane has addressed 40,000+ leaders across 12 countries.",
          }),
          sec("services", "Speaking topics", {
            items: ["Calm leadership", "Creative teams", "Decision-making under pressure"],
          }),
          sec("testimonials", "Event organisers", {
            items: ["\"The standing ovation said it all.\" — Conference Director"],
          }),
          sec("contact", "Booking enquiries", { subheading: "2026 dates now open." }),
        ]),
      ],
      ["Home"]
    ),
  },
  {
    id: "landing-bold",
    name: "Landing Bold",
    category: "Landing Page",
    description:
      "A focused landing page for a product launch, waitlist or lead-generation campaign.",
    palette: { primary: "#111827", accent: "#F97316", background: "#FFFFFF" },
    design: design(
      { primary: "#111827", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS },
      [
        page("Home", "home", [
          sec("hero", "Launch faster with less busywork", {
            subheading: "Join 2,000+ teams already on the waitlist.",
            buttonText: "Join the waitlist",
            buttonLink: "#contact",
          }),
          sec("services", "Why teams switch", {
            items: ["Set up in minutes", "No credit card required", "Cancel anytime"],
          }),
          sec("testimonials", "Early users", {
            items: ["\"It replaced three tools for us.\" — Beta user"],
          }),
          sec("contact", "Get early access", { subheading: "We invite new users every week." }),
        ]),
      ],
      ["Home"]
    ),
  },
];

export function getTemplate(id: string | null | undefined): WebsiteTemplate | undefined {
  return websiteTemplates.find((t) => t.id === id);
}

export function cloneDesign(design: SiteDesign): SiteDesign {
  return JSON.parse(JSON.stringify(design)) as SiteDesign;
}

export function designFromLegacyCopy(
  name: string,
  description: string | null,
  copy: string | null
): SiteDesign {
  const lines = (copy || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const heroHeading = lines[0] || name || "My Website";
  const rest = lines.slice(1);
  const sections: SiteSection[] = [
    sec("hero", heroHeading, {
      subheading: description || undefined,
      buttonText: "Get in touch",
      buttonLink: "#contact",
    }),
  ];
  if (rest.length > 0) {
    sections.push(
      sec("about", "About", {
        body: rest.join("\n\n"),
      })
    );
  }
  sections.push(sec("contact", "Contact us", { subheading: "We reply within one business day." }));

  const home = page("Home", "home", sections);
  const contact = page("Contact", "contact", [
    sec("contact", "Contact us", { subheading: "We reply within one business day." }),
  ]);
  return design(
    { primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS },
    [home, contact],
    ["Home", "Contact"]
  );
}

export function resolveDesign(project: any): SiteDesign {
  if (project?.design && typeof project.design === "object" && Array.isArray(project.design.pages)) {
    return project.design as SiteDesign;
  }
  if (typeof project?.sections === "string" && project.sections.trim()) {
    try {
      const parsed = JSON.parse(project.sections);
      if (parsed && Array.isArray(parsed.pages)) return parsed as SiteDesign;
    } catch {
      // fall through to legacy conversion
    }
  }
  return designFromLegacyCopy(project?.name || "My Website", project?.description, project?.copy);
}

export function countPages(design: SiteDesign): number {
  return design.pages?.length || 0;
}
