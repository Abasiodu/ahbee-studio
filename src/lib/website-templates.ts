export type SiteSectionType =
  | "hero"
  | "about"
  | "services"
  | "portfolio"
  | "testimonials"
  | "faq"
  | "contact"
  | "cta"
  | "gallery"
  | "pricing"
  | "team"
  | "stats"
  | "process"
  | "features";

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

export interface SitePlugin {
  id: string;
  enabled: boolean;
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
  plugins?: SitePlugin[];
  whatsapp?: string;
  contactEmail?: string;
  socialLinks?: { linkedin?: string; instagram?: string; behance?: string; github?: string };
  mediaSlots?: import("./website-media").WebsiteMediaSlot[];
}

export interface WebsiteTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  palette: { primary: string; accent: string; background: string };
  design: SiteDesign;
}

export const SITE_PLUGINS = [
  { id: "whatsapp", name: "WhatsApp button", hint: "Floating chat button on every page" },
  { id: "contact-form", name: "Contact form", hint: "Name, email, phone and message fields" },
  { id: "gallery", name: "Photo gallery", hint: "Show your work in a simple grid" },
  { id: "testimonials", name: "Reviews", hint: "Customer words near the bottom of pages" },
  { id: "faq", name: "FAQ accordion", hint: "Answers people can open and close" },
  { id: "booking", name: "Booking prompt", hint: "Clear next step for appointments and calls" },
] as const;

export type SitePluginId = (typeof SITE_PLUGINS)[number]["id"];

let counter = 0;
function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newSectionId(type: string): string {
  return uid(type);
}

export function newPageId(): string {
  return uid("page");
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
    plugins: SITE_PLUGINS.map((p) => ({ id: p.id, enabled: true })),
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

interface TemplateSeed {
  id: string;
  name: string;
  category: string;
  description: string;
  primary: string;
  accent: string;
  background: string;
  text: string;
  font: string;
  brand: string;
  heroHeading: string;
  heroSub: string;
  heroButton: string;
  aboutHeading: string;
  aboutBody: string;
  servicesHeading: string;
  services: string[];
  workHeading: string;
  work: string[];
  reviews: string[];
  faqs: string[];
  prices: string[];
  team: string[];
  steps: string[];
  stats: string[];
  features: string[];
  gallery: string[];
  ctaHeading: string;
  ctaSub: string;
  ctaButton: string;
  contactHeading: string;
  contactSub: string;
}

function buildPages(t: TemplateSeed): SitePage[] {
  const home = page("Home", "home", [
    sec("hero", t.heroHeading, { subheading: t.heroSub, buttonText: t.heroButton, buttonLink: "#contact" }),
    sec("stats", "Numbers people notice", { items: t.stats }),
    sec("about", t.aboutHeading, { body: t.aboutBody }),
    sec("services", t.servicesHeading, { items: t.services }),
    sec("features", "Why people choose us", { items: t.features }),
    sec("portfolio", t.workHeading, { items: t.work }),
    sec("gallery", "A closer look", { items: t.gallery }),
    sec("testimonials", "Kind words", { items: t.reviews }),
    sec("faq", "Questions we hear often", { items: t.faqs }),
    sec("cta", t.ctaHeading, { subheading: t.ctaSub, buttonText: t.ctaButton, buttonLink: "#contact" }),
  ]);

  const about = page("About", "about", [
    sec("hero", `About ${t.brand}`, { subheading: t.aboutBody, buttonText: "Meet the team", buttonLink: "#team" }),
    sec("about", "Our story", { body: `${t.aboutBody}\n\nWe started small and grew by doing good work for people nearby. That still shapes how we work today.` }),
    sec("stats", "At a glance", { items: t.stats }),
    sec("features", "What we stand for", { items: t.features }),
    sec("process", "How we work", { items: t.steps }),
    sec("team", "The people behind it", { items: t.team }),
    sec("gallery", "Inside the day to day", { items: t.gallery }),
    sec("testimonials", "What clients say", { items: t.reviews }),
    sec("faq", "About us, answered", { items: t.faqs }),
    sec("cta", "Come and say hello", { subheading: "We are happy to talk through what you need.", buttonText: "Get in touch", buttonLink: "#contact" }),
  ]);

  const services = page("Services", "services", [
    sec("hero", t.servicesHeading, { subheading: "Clear options, honest prices and no pressure.", buttonText: "See prices", buttonLink: "#pricing" }),
    sec("services", "Everything we offer", { items: t.services }),
    sec("features", "Included with every job", { items: t.features }),
    sec("process", "How it works", { items: t.steps }),
    sec("pricing", "Simple pricing", { items: t.prices }),
    sec("portfolio", "Recent examples", { items: t.work }),
    sec("gallery", "See it in practice", { items: t.gallery }),
    sec("testimonials", "Clients on the service", { items: t.reviews }),
    sec("faq", "Service questions", { items: t.faqs }),
    sec("cta", "Ready when you are", { subheading: t.ctaSub, buttonText: t.ctaButton, buttonLink: "#contact" }),
  ]);

  const work = page("Work", "work", [
    sec("hero", t.workHeading, { subheading: "A few recent pieces of work we are proud of.", buttonText: "Start yours", buttonLink: "#contact" }),
    sec("portfolio", "Selected work", { items: t.work }),
    sec("gallery", "Gallery", { items: t.gallery }),
    sec("stats", "Results so far", { items: t.stats }),
    sec("about", "How we approach each project", { body: t.aboutBody }),
    sec("process", "From brief to finished", { items: t.steps }),
    sec("services", "What we can do for you", { items: t.services }),
    sec("testimonials", "From the people involved", { items: t.reviews }),
    sec("faq", "Working with us", { items: t.faqs }),
    sec("cta", "Your project could be next", { subheading: t.ctaSub, buttonText: t.ctaButton, buttonLink: "#contact" }),
  ]);

  const contact = page("Contact", "contact", [
    sec("hero", t.contactHeading, { subheading: t.contactSub, buttonText: "Send a message", buttonLink: "#contact" }),
    sec("contact", "Send us a message", { subheading: t.contactSub, buttonText: "Send message" }),
    sec("about", "What happens next", { body: "Send a short message and we will reply within one business day. If it helps, tell us your timeline and budget range." }),
    sec("services", "Ways to reach us", { items: ["Send the form on this page", "Call during opening hours", "Visit us in person by appointment"] }),
    sec("process", "Simple next steps", { items: t.steps }),
    sec("pricing", "Good to know on price", { items: t.prices }),
    sec("team", "Who you will hear from", { items: t.team }),
    sec("testimonials", "People who got in touch", { items: t.reviews }),
    sec("faq", "Before you write", { items: t.faqs }),
    sec("cta", t.ctaHeading, { subheading: t.ctaSub, buttonText: t.ctaButton, buttonLink: "#contact" }),
  ]);

  return [home, about, services, work, contact];
}

function makeTemplate(t: TemplateSeed): WebsiteTemplate {
  const pages = buildPages(t);
  return {
    id: t.id,
    name: t.name,
    category: t.category,
    description: t.description,
    palette: { primary: t.primary, accent: t.accent, background: t.background },
    design: design(
      { primary: t.primary, accent: t.accent, background: t.background, text: t.text, font: t.font },
      pages,
      ["Home", "About", "Services", "Work", "Contact"]
    ),
  };
}

const seeds: TemplateSeed[] = [
  {
    id: "agency-navy",
    name: "Agency Navy",
    category: "Agency",
    description: "A confident agency site with services, work, reviews and a clear way to start a project.",
    primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS,
    brand: "the agency",
    heroHeading: "We grow brands people remember",
    heroSub: "Strategy, creative and media under one roof, with reporting you can actually read.",
    heroButton: "Start a project",
    aboutHeading: "A small senior team",
    aboutBody: "You talk to the people doing the work. No layers of account managers passing messages along.",
    servicesHeading: "What we do",
    services: ["Brand strategy", "Social media", "SEO and content", "Paid advertising"],
    workHeading: "Selected work",
    work: ["Fintech rebrand with more enquiries", "Online store growth campaign", "Restaurant launch that filled weekends"],
    reviews: ["Enquiries doubled in one quarter. Sarah M.", "The clearest reporting we have ever had. David K."],
    faqs: ["How fast do we start? Usually within two weeks.", "Do you work with small budgets? Yes, we scope honestly."],
    prices: ["Starter project from $1,500", "Monthly growth retainer from $900", "Full brand and web package on request"],
    team: ["Strategy lead", "Creative lead", "Media buyer", "Content writer"],
    steps: ["Discovery call", "Plan and fixed quote", "Weekly updates", "Launch and review"],
    stats: ["120+ brands supported", "4.1x average return on ad spend", "9 years in business"],
    features: ["Weekly progress notes", "One point of contact", "Clear monthly reporting"],
    gallery: ["Studio planning session", "Campaign shoot day", "Brand workshop"],
    ctaHeading: "Ready to grow?",
    ctaSub: "Book a free strategy call and we will map the first steps.",
    ctaButton: "Book a call",
    contactHeading: "Let us talk",
    contactSub: "Tell us about your goals and we will reply within one business day.",
  },
  {
    id: "business-classic",
    name: "Business Classic",
    category: "Business",
    description: "A clean company website for established businesses that want trust and easy contact.",
    primary: "#1E3A8A", accent: "#2563EB", background: "#F8FAFC", text: "#1F2937", font: FONT_SANS,
    brand: "our company",
    heroHeading: "Reliable service, done properly",
    heroSub: "Trusted by local businesses for over a decade.",
    heroButton: "Get a quote",
    aboutHeading: "About us",
    aboutBody: "We help companies run smoothly with dependable service, clear pricing and friendly support.",
    servicesHeading: "Our services",
    services: ["Consultations", "Maintenance plans", "Support contracts", "Project delivery"],
    workHeading: "Recent work",
    work: ["Office support contract renewed for year three", "Warehouse project delivered on time", "Seasonal maintenance programme"],
    reviews: ["They answer quickly and fix things properly. Helen R.", "Clear invoices and no surprises. Paul T."],
    faqs: ["How fast do you respond? Within one business day.", "Do you offer contracts? Yes, monthly rolling plans are available."],
    prices: ["Callout visit from $80", "Monthly support from $250", "Project quotes are fixed before work starts"],
    team: ["Operations manager", "Senior technician", "Customer support lead"],
    steps: ["Tell us what you need", "Fixed quote", "Work scheduled", "Follow up visit"],
    stats: ["10+ years serving the area", "98% of jobs finished on schedule", "300+ happy customers"],
    features: ["Clear pricing before work starts", "Friendly local team", "Written quotes"],
    gallery: ["Our workshop", "Team on site", "Finished project"],
    ctaHeading: "Need a hand?",
    ctaSub: "Ask for a quote and we will reply within one business day.",
    ctaButton: "Request a quote",
    contactHeading: "Contact us",
    contactSub: "We reply within one business day.",
  },
  {
    id: "portfolio-minimal",
    name: "Portfolio Minimal",
    category: "Portfolio",
    description: "A quiet portfolio for designers and photographers who want the work to lead.",
    primary: "#111827", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS,
    brand: "Alex Morgan",
    heroHeading: "Alex Morgan, visual designer",
    heroSub: "Brand and digital design for ambitious teams.",
    heroButton: "View work",
    aboutHeading: "About Alex",
    aboutBody: "Eight years designing for startups and studios across three continents.",
    servicesHeading: "Services",
    services: ["Brand identity", "Website design", "Mobile app screens", "Art direction"],
    workHeading: "Selected work",
    work: ["Editorial redesign", "Mobile app interface", "Brand identity system", "Photography series"],
    reviews: ["Alex made our brand feel grown up. Nina L.", "Fast, thoughtful and easy to work with. Omar S."],
    faqs: ["Are you available now? Yes, booking new projects.", "Do you take small jobs? Yes, depending on timing."],
    prices: ["Brand identity from $1,200", "Website design from $2,000", "Day rate on request"],
    team: ["Alex Morgan, designer", "Freelance developer partners"],
    steps: ["Intro call", "Concepts", "Refinement", "Handover files"],
    stats: ["8 years of practice", "60+ projects shipped", "12 countries"],
    features: ["Direct communication", "Two concept rounds", "Organised handover"],
    gallery: ["Recent identity work", "App screens", "Print pieces"],
    ctaHeading: "Have a project in mind?",
    ctaSub: "Send a short note about timing and scope.",
    ctaButton: "Start a conversation",
    contactHeading: "Work with me",
    contactSub: "Currently booking new projects.",
  },
  {
    id: "restaurant-warm",
    name: "Restaurant Warm",
    category: "Restaurant",
    description: "A warm restaurant site with menu highlights, story, reviews and easy reservations.",
    primary: "#7C2D12", accent: "#F97316", background: "#FFF7ED", text: "#431407", font: FONT_SERIF,
    brand: "the restaurant",
    heroHeading: "Fire kissed flavours, made fresh daily",
    heroSub: "Wood fired kitchen and a seasonal menu in the heart of town.",
    heroButton: "Book a table",
    aboutHeading: "Our story",
    aboutBody: "Family run since 2012. Every dish starts in our garden and ends over open flame.",
    servicesHeading: "Chef favourites",
    services: ["Charred corn ribs", "Slow smoked brisket", "Garden greens salad", "Burnt Basque cheesecake"],
    workHeading: "From the kitchen",
    work: ["Weekend tasting menu", "Garden harvest specials", "Private dining evenings"],
    reviews: ["Best meal we have had all year. Priya", "Book ahead, it fills up fast. Tom"],
    faqs: ["Do you take walk ins? Yes, when tables allow.", "Vegetarian options? Plenty, ask for the seasonal list."],
    prices: ["Lunch menu from $14", "Dinner mains from $22", "Tasting menu $55 per person"],
    team: ["Head chef", "Sous chef", "Front of house lead"],
    steps: ["Book a table", "Tell us about allergies", "Enjoy the evening"],
    stats: ["Open since 2012", "4.9 average guest rating", "Seasonal menu changes"],
    features: ["Local ingredients", "Family friendly", "Private dining room"],
    gallery: ["Open flame cooking", "Fresh garden produce", "Dining room"],
    ctaHeading: "Hungry?",
    ctaSub: "Book a table and we will take care of the rest.",
    ctaButton: "Reserve now",
    contactHeading: "Reservations",
    contactSub: "Open Tuesday to Sunday, 11am to 10pm.",
  },
  {
    id: "beauty-elegant",
    name: "Beauty Elegant",
    category: "Beauty",
    description: "An elegant salon site with treatments, prices, reviews and simple booking.",
    primary: "#831843", accent: "#EC4899", background: "#FDF2F8", text: "#500724", font: FONT_SERIF,
    brand: "the studio",
    heroHeading: "Look radiant, feel unstoppable",
    heroSub: "Hair, skin and beauty treatments by certified specialists.",
    heroButton: "Book now",
    aboutHeading: "About the studio",
    aboutBody: "A calm space, honest advice and treatments matched to your hair and skin.",
    servicesHeading: "Treatments",
    services: ["Signature haircut and style", "Balayage colour", "Glow facial", "Bridal packages"],
    workHeading: "Recent looks",
    work: ["Soft balayage refresh", "Bridal party styling", "Skin glow programme"],
    reviews: ["My hair has never looked better. Lena", "So relaxing, and the results last. Aisha"],
    faqs: ["Walk ins? Welcome, appointments preferred.", "Patch test needed? Yes for colour, we will book it free."],
    prices: ["Haircut from $45", "Colour from $120", "Facial from $70"],
    team: ["Senior stylist", "Colour specialist", "Skin therapist"],
    steps: ["Book online or call", "Consultation", "Treatment", "Aftercare advice"],
    stats: ["Certified specialists", "4.9 client rating", "Premium products used"],
    features: ["Free consultation", "Calm private rooms", "Aftercare guidance"],
    gallery: ["Studio interior", "Colour work", "Treatment room"],
    ctaHeading: "Ready for a refresh?",
    ctaSub: "Book your visit today.",
    ctaButton: "Book appointment",
    contactHeading: "Book your visit",
    contactSub: "Walk ins welcome, appointments preferred.",
  },
  {
    id: "consulting-pro",
    name: "Consulting Pro",
    category: "Consulting",
    description: "A credible consulting site with expertise, process, pricing and enquiry capture.",
    primary: "#0F172A", accent: "#F97316", background: "#FFFFFF", text: "#0F172A", font: FONT_SANS,
    brand: "the firm",
    heroHeading: "Clarity for complex decisions",
    heroSub: "Strategy and operations consulting for growing companies.",
    heroButton: "Request a consultation",
    aboutHeading: "How we work",
    aboutBody: "Fixed scope engagements, weekly working sessions and measurable outcomes. No long decks that sit unread.",
    servicesHeading: "Areas of expertise",
    services: ["Growth strategy", "Operations improvement", "Market entry", "Leadership coaching"],
    workHeading: "Recent engagements",
    work: ["Cost reduction programme", "New market launch plan", "Team structure redesign"],
    reviews: ["Clear thinking and fast follow through. Rachel B.", "Worth every hour. James W."],
    faqs: ["Engagement length? Most projects run six to twelve weeks.", "Pricing? Fixed fee agreed upfront."],
    prices: ["Discovery sprint from $2,500", "Full engagement on fixed quote", "Advisory retainer monthly"],
    team: ["Managing partner", "Operations consultant", "Research analyst"],
    steps: ["Confidential intro call", "Fixed scope proposal", "Weekly working sessions", "Review and handover"],
    stats: ["40+ engagements", "Average 18% cost saving found", "Clients in 6 industries"],
    features: ["Fixed fees", "Weekly sessions", "Written recommendations"],
    gallery: ["Strategy workshop", "Client site visit", "Planning session"],
    ctaHeading: "Start the conversation",
    ctaSub: "Confidential and without obligation.",
    ctaButton: "Book an intro call",
    contactHeading: "Contact",
    contactSub: "We reply within one business day.",
  },
  {
    id: "construction-solid",
    name: "Construction Solid",
    category: "Construction",
    description: "A sturdy construction site with projects, services and quote requests.",
    primary: "#1E3A8A", accent: "#F59E0B", background: "#F8FAFC", text: "#111827", font: FONT_SANS,
    brand: "the builders",
    heroHeading: "Built right, built to last",
    heroSub: "Residential and commercial construction, delivered on schedule.",
    heroButton: "Get a free quote",
    aboutHeading: "About the team",
    aboutBody: "Licensed builders with a tidy site, clear timelines and written quotes.",
    servicesHeading: "What we build",
    services: ["New homes", "Renovations", "Commercial fit outs", "Extensions"],
    workHeading: "Recent projects",
    work: ["Riverside family home", "Office fit out", "Heritage restoration"],
    reviews: ["On time and on budget. Rare and appreciated. Mark D.", "Tidy site and clear updates. Sarah P."],
    faqs: ["Free quotes? Yes, site visits are free nearby.", "Timelines? Written into every quote."],
    prices: ["Renovations on fixed quote", "Extensions from $60,000", "Fit outs scoped per site"],
    team: ["Project manager", "Site foreman", "Carpentry crew"],
    steps: ["Site visit", "Written quote", "Scheduled build", "Final walkthrough"],
    stats: ["15 years building", "200+ projects completed", "Licensed and insured"],
    features: ["Written quotes", "Weekly photo updates", "Licensed team"],
    gallery: ["Framing stage", "Finished kitchen", "Exterior complete"],
    ctaHeading: "Planning a build?",
    ctaSub: "Request a free quote and site visit.",
    ctaButton: "Request quote",
    contactHeading: "Request a quote",
    contactSub: "Free site visits within 25km.",
  },
  {
    id: "store-bright",
    name: "Store Bright",
    category: "Store",
    description: "A bright store front with featured products, delivery notes and easy help.",
    primary: "#065F46", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS,
    brand: "the store",
    heroHeading: "Everyday essentials, beautifully made",
    heroSub: "Free delivery over $50 and 30 day easy returns.",
    heroButton: "Shop bestsellers",
    aboutHeading: "Why shop with us",
    aboutBody: "Small batch quality, plastic free packaging and support from real humans.",
    servicesHeading: "Featured products",
    services: ["Everyday carry tote", "Stoneware mug set", "Linen throw", "Desk organiser"],
    workHeading: "Customer favourites",
    work: ["Bestselling tote restocked", "New stoneware colours", "Gift sets for the season"],
    reviews: ["Quality is better than the photos. Mia C.", "Delivery was fast and packaging lovely. Ben H."],
    faqs: ["Delivery time? Two to four business days.", "Returns? Free within 30 days."],
    prices: ["Tote $38", "Mug set $54", "Throw $72"],
    team: ["Small family team", "Packing and dispatch crew"],
    steps: ["Choose your items", "Checkout securely", "Packed plastic free", "Delivered to your door"],
    stats: ["10,000+ orders shipped", "4.8 average rating", "Plastic free packaging"],
    features: ["Free delivery over $50", "30 day returns", "Real human support"],
    gallery: ["Product photography", "Packing bench", "New arrivals shelf"],
    ctaHeading: "Find your favourites",
    ctaSub: "Bestsellers restocked this week.",
    ctaButton: "Start shopping",
    contactHeading: "Need help?",
    contactSub: "We reply within one business day.",
  },
  {
    id: "personal-brand",
    name: "Personal Brand",
    category: "Personal Brand",
    description: "A speaker and author site with bio, topics, reviews and booking enquiries.",
    primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SERIF,
    brand: "Jane Cooper",
    heroHeading: "Jane Cooper, speaker and author",
    heroSub: "Keynotes on leadership, creativity and calm productivity.",
    heroButton: "Book Jane to speak",
    aboutHeading: "About Jane",
    aboutBody: "Former COO turned speaker. Jane has addressed 40,000 leaders across 12 countries.",
    servicesHeading: "Speaking topics",
    services: ["Calm leadership", "Creative teams", "Decisions under pressure"],
    workHeading: "Recent stages",
    work: ["National leadership summit", "University founders week", "Company all hands keynote"],
    reviews: ["The standing ovation said it all. Conference Director", "Practical and warm. Event lead"],
    faqs: ["Travel? Yes, worldwide from base.", "Virtual talks? Available on request."],
    prices: ["Keynote fee on request", "Half day workshop quoted per event", "Book and podcast appearances"],
    team: ["Jane Cooper", "Booking assistant"],
    steps: ["Enquiry call", "Topic and date agreed", "Briefing pack", "Event day"],
    stats: ["40,000 leaders reached", "12 countries", "2 books published"],
    features: ["Tailored to your audience", "Briefing call included", "Signed books available"],
    gallery: ["On stage", "Book signing", "Workshop room"],
    ctaHeading: "Bring Jane to your event",
    ctaSub: "2026 dates are now open.",
    ctaButton: "Send booking enquiry",
    contactHeading: "Booking enquiries",
    contactSub: "2026 dates now open.",
  },
  {
    id: "landing-bold",
    name: "Landing Bold",
    category: "Landing Page",
    description: "A focused landing page for a launch, waitlist or lead generation campaign.",
    primary: "#111827", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS,
    brand: "the product",
    heroHeading: "Launch faster with less busywork",
    heroSub: "Join 2,000 teams already on the waitlist.",
    heroButton: "Join the waitlist",
    aboutHeading: "Why we built it",
    aboutBody: "Teams told us the busywork was slowing launches. This removes the repetitive parts.",
    servicesHeading: "Why teams switch",
    services: ["Set up in minutes", "No credit card required", "Cancel anytime"],
    workHeading: "Early results",
    work: ["Beta teams onboarded", "First 2,000 waitlist signups", "Launch week planned"],
    reviews: ["It replaced three tools for us. Beta user", "Setup took ten minutes. Founder"],
    faqs: ["When does it launch? Invites go out weekly.", "Pricing? Early users lock launch pricing."],
    prices: ["Free during beta", "Starter plan at launch", "Team plan at launch"],
    team: ["Product team", "Support team"],
    steps: ["Join the waitlist", "Get your invite", "Set up in minutes", "Invite your team"],
    stats: ["2,000 on the waitlist", "10 minute setup", "4.9 beta rating"],
    features: ["No credit card", "Weekly invites", "Cancel anytime"],
    gallery: ["Product screens", "Team working", "Launch planning"],
    ctaHeading: "Get early access",
    ctaSub: "We invite new users every week.",
    ctaButton: "Join now",
    contactHeading: "Get early access",
    contactSub: "We invite new users every week.",
  },
];

export const websiteTemplates: WebsiteTemplate[] = seeds.map(makeTemplate);

const minimalPortfolio = websiteTemplates.find((template) => template.id === "portfolio-minimal");
if (minimalPortfolio) {
  const portfolioVariants = [
    {
      id: "portfolio-editorial",
      name: "Portfolio Editorial",
      description: "A warm editorial portfolio for writers, consultants and independent professionals.",
      primary: "#3B2F2F", accent: "#B46A4B", background: "#FBF7F1",
      heading: "Thoughtful work. Measurable impact.", intro: "Independent consultant partnering with teams to turn complex challenges into clear, lasting results.",
      workHeading: "Selected achievements", workItems: ["Led a team-wide strategy that improved delivery times by 32%", "Published research featured in leading industry journals", "Built a cross-functional programme adopted across 4 markets"], font: FONT_SERIF,
    },
    {
      id: "portfolio-creative",
      name: "Portfolio Creative",
      description: "A bold, image-forward portfolio for creative professionals and visual storytellers.",
      primary: "#172554", accent: "#F97316", background: "#F4F7FB",
      heading: "Ideas made visible.", intro: "Multidisciplinary creative bringing brand, digital and moving-image projects to life.",
      workHeading: "Featured projects", workItems: ["Identity system for a culture-led start-up", "Campaign film reaching audiences in 12 countries", "Digital experience recognised for accessible design"], font: FONT_SANS,
    },
  ];
  for (const variant of portfolioVariants) {
    const variantDesign = cloneDesign(minimalPortfolio.design);
    variantDesign.theme = { ...variantDesign.theme, primary: variant.primary, accent: variant.accent, background: variant.background, font: variant.font };
    const home = variantDesign.pages[0];
    if (home) {
      const hero = home.sections.find((section) => section.type === "hero");
      if (hero) { hero.heading = variant.heading; hero.subheading = variant.intro; }
      const about = home.sections.find((section) => section.type === "about");
      if (about) { about.heading = "Profile & experience"; about.body = "Introduce yourself, share your professional background, qualifications and the approach you bring to every project."; }
      const skills = home.sections.find((section) => section.type === "services");
      if (skills) { skills.heading = "Skills & qualifications"; skills.items = ["Strategic thinking", "Project leadership", "Professional certification", "Clear communication"]; }
      const work = home.sections.find((section) => section.type === "portfolio");
      if (work) { work.heading = variant.workHeading; work.items = variant.workItems; }
      const gallery = home.sections.find((section) => section.type === "gallery");
      if (gallery) { gallery.heading = "Work in pictures"; gallery.items = ["Project image one", "Project image two", "Project video or image"]; }
      const stats = home.sections.find((section) => section.type === "stats");
      if (stats) { stats.heading = "Experience & milestones"; stats.items = ["8+ years experience", "35+ projects delivered", "3 industry awards"]; }
    }
    websiteTemplates.push({
      id: variant.id, name: variant.name, category: "Portfolio", description: variant.description,
      palette: { primary: variant.primary, accent: variant.accent, background: variant.background }, design: variantDesign,
    });
  }
}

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
  const filler = (heading: string, body?: string): SiteSection[] => [
    sec("about", heading, { body: body || "Add your own words here in the editor." }),
  ];
  const homeSections: SiteSection[] = [
    sec("hero", heroHeading, {
      subheading: description || undefined,
      buttonText: "Get in touch",
      buttonLink: "#contact",
    }),
    ...filler("About", rest.join("\n\n") || undefined),
    sec("services", "What we offer", { items: ["Service one", "Service two", "Service three"] }),
    sec("features", "Why choose us", { items: ["Friendly service", "Clear pricing", "Reliable follow up"] }),
    sec("portfolio", "Our work", { items: ["Project one", "Project two", "Project three"] }),
    sec("gallery", "Gallery", { items: ["Photo one", "Photo two", "Photo three"] }),
    sec("testimonials", "Kind words", { items: ["A happy customer quote goes here."] }),
    sec("faq", "Questions", { items: ["How do we start? Send a message below."] }),
    sec("cta", "Ready to talk?", { subheading: "We reply within one business day.", buttonText: "Contact us", buttonLink: "#contact" }),
    sec("contact", "Contact us", { subheading: "We reply within one business day.", buttonText: "Send message" }),
  ];

  const extraPage = (pageName: string, slug: string): SitePage =>
    page(pageName, slug, [
      sec("hero", pageName, { subheading: description || undefined, buttonText: "Get in touch", buttonLink: "#contact" }),
      sec("about", `About this page`, { body: "Write what belongs on this page, then add sections below." }),
      sec("services", "Highlights", { items: ["Highlight one", "Highlight two", "Highlight three"] }),
      sec("features", "Good to know", { items: ["Clear information", "Friendly tone", "Easy next step"] }),
      sec("portfolio", "Examples", { items: ["Example one", "Example two"] }),
      sec("gallery", "Gallery", { items: ["Photo one", "Photo two"] }),
      sec("testimonials", "Kind words", { items: ["A customer quote goes here."] }),
      sec("faq", "Questions", { items: ["A common question and its answer."] }),
      sec("cta", "Next step", { subheading: "Tell us what you need.", buttonText: "Contact us", buttonLink: "#contact" }),
      sec("contact", "Contact us", { subheading: "We reply within one business day.", buttonText: "Send message" }),
    ]);

  const home = page("Home", "home", homeSections);
  return design(
    { primary: "#1E3A8A", accent: "#F97316", background: "#FFFFFF", text: "#111827", font: FONT_SANS },
    [home, extraPage("About", "about"), extraPage("Services", "services"), extraPage("Work", "work"), extraPage("Contact", "contact")],
    ["Home", "About", "Services", "Work", "Contact"]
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

export function countSections(design: SiteDesign): number {
  return (design.pages || []).reduce((sum, p) => sum + (p.sections?.length || 0), 0);
}

export function isPluginEnabled(design: SiteDesign, pluginId: string): boolean {
  if (!design.plugins || design.plugins.length === 0) return true;
  const found = design.plugins.find((p) => p.id === pluginId);
  return found ? found.enabled : true;
}

export function setPluginEnabled(design: SiteDesign, pluginId: string, enabled: boolean): SiteDesign {
  const next = cloneDesign(design);
  if (!next.plugins) next.plugins = SITE_PLUGINS.map((p) => ({ id: p.id, enabled: true }));
  const found = next.plugins.find((p) => p.id === pluginId);
  if (found) found.enabled = enabled;
  else next.plugins.push({ id: pluginId, enabled });
  return next;
}
