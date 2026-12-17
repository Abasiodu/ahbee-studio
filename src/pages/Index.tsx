import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AhbeeLogo } from "@/components/ahbee-logo";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { PLAN_FEATURES, PLAN_LABELS, PLAN_PRICES } from "@/lib/plans";
import { AdCard, type AdItem } from "@/components/ad-card";
import {
  ArrowRight,
  Bot,
  FileText,
  Search,
  Users,
  Mail,
  Globe,
  BarChart3,
  Plug,
  Megaphone,
  Check,
  Sparkles,
} from "lucide-react";

const tools = [
  {
    icon: Bot,
    title: "AI Assistant",
    text: "Ask for a plan, a strategy or a quick second opinion. The assistant writes the answer and your chats stay saved in your account.",
    href: "/ai-assistant",
  },
  {
    icon: FileText,
    title: "Content Generator",
    text: "Posts for Instagram, Facebook, LinkedIn and TikTok, plus blog posts and ad copy. Pick a tone, generate, edit and save.",
    href: "/content-generator",
  },
  {
    icon: Globe,
    title: "Website Builder",
    text: "Start from a full template with five pages and ten sections on each page. Change the words, colours and pages until it feels like yours.",
    href: "/website-builder",
  },
  {
    icon: Search,
    title: "SEO Audit",
    text: "Check a website for the basics that affect search, then work through the fixes in plain language.",
    href: "/seo-audit",
  },
  {
    icon: Mail,
    title: "Email Marketing",
    text: "Draft campaigns with help from the assistant, then send through your own Sender, Brevo or MailerLite account when you are ready.",
    href: "/email-marketing",
  },
  {
    icon: BarChart3,
    title: "Reports",
    text: "Keep your numbers in one place and ask the assistant to explain what changed and what to do next.",
    href: "/reports",
  },
  {
    icon: Users,
    title: "Clients",
    text: "A simple list of the businesses you look after, with notes and contact details close at hand.",
    href: "/clients",
  },
  {
    icon: Plug,
    title: "Integrations",
    text: "Connect Google, Facebook, Instagram, TikTok and LinkedIn with one sign in each. Your keys and tokens stay on the server.",
    href: "/integrations",
  },
];

const sampleAds: AdItem[] = [
  {
    id: "sample-1",
    title: "Ahbee Agency website design",
    kind: "service",
    description: "A proper website for your business, built and looked after by our team.",
    price_label: "From ₦150,000",
    category: "Web design",
  },
];

export default function Index() {
  const { isAuthenticated, loading } = useAuth();
  const [ads, setAds] = useState<AdItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("advertisements")
        .select(
          "id, title, kind, description, image_url, link_url, price_label, category, whatsapp_url, instagram_url, facebook_url, tiktok_url, x_url, email, phone"
        )
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(3);
      if (!cancelled && data && data.length > 0) setAds(data as AdItem[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FFF9F2]">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-orange-600" />
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FFF9F2] px-6">
        <div className="text-center">
          <p className="text-lg font-semibold text-stone-900">You are signed in.</p>
          <Link
            to="/dashboard"
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-orange-600 px-6 py-3 font-semibold text-white hover:bg-orange-700"
          >
            Go to your dashboard <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  const shownAds = ads.length > 0 ? ads : sampleAds;

  return (
    <div className="min-h-screen bg-[#FFF9F2] text-stone-900">
      <header className="sticky top-0 z-20 border-b border-orange-900/10 bg-[#FFF9F2]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-3 py-4 sm:px-5">
          <Link to="/" className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <AhbeeLogo alt="" className="h-12 sm:h-14" />
            <span className="whitespace-nowrap text-base font-bold tracking-tight sm:text-lg">Ahbee AI</span>
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/pricing"
              className="hidden rounded-full px-4 py-2 text-sm font-medium text-stone-700 hover:bg-orange-600/10 sm:block"
            >
              Pricing
            </Link>
            <Link
              to="/auth/login"
              className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 hover:bg-orange-600/10"
            >
              Sign in
            </Link>
            <Link
              to="/auth/register"
              className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800"
            >
              Create account
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-orange-600/25 bg-white px-3 py-1 text-xs font-semibold text-orange-700">
                <Sparkles className="h-3.5 w-3.5" /> Ahbee AI assistant
              </p>
              <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl">
                Marketing work, without the blank page.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-stone-600">
                Ahbee AI helps small agencies and business owners plan campaigns, write content,
                build websites and keep clients organised. You bring the business knowledge. The
                assistant helps with the words and the first draft.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  to="/auth/register"
                  className="inline-flex items-center gap-2 rounded-full bg-orange-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-orange-700"
                >
                  Start free <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/auth/login"
                  className="inline-flex items-center rounded-full border border-stone-300 bg-white px-6 py-3 font-semibold text-stone-800 hover:border-stone-400"
                >
                  Sign in
                </Link>
              </div>
              <p className="mt-4 text-sm text-stone-500">
                Free plan included. No card needed to look around.
              </p>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-[0_20px_50px_rgba(124,45,18,0.10)]">
              <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-600/10 text-orange-700">
                  <Bot className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-semibold">Ahbee Assistant</p>
                  <p className="text-xs text-stone-500">Saved to your account</p>
                </div>
              </div>
              <div className="space-y-3 py-4 text-sm leading-relaxed">
                <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-stone-900 px-4 py-3 text-white">
                  I run a small bakery. What should I post this week?
                </p>
                <p className="max-w-[90%] rounded-2xl rounded-bl-md bg-orange-50 px-4 py-3 text-stone-800">
                  Start with three posts people can act on. Monday: a short video of the morning
                  bake. Wednesday: a customer favourite with a clear price and opening hours.
                  Friday: a weekend pre-order reminder with one simple call to action.
                </p>
              </div>
              <AdCard ad={shownAds[0]} />
              <p className="mt-3 text-center text-[11px] text-stone-400">
                Sponsored cards like this appear between answers when a business has uploaded an ad.
              </p>
            </div>
          </div>
        </section>

        <section className="border-y border-orange-900/10 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight">The everyday tools, in one place</h2>
              <p className="mt-3 leading-relaxed text-stone-600">
                Nothing fancy. Open the tool you need, do the work, and move on. Everything you save
                stays with your account.
              </p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {tools.map((tool) => (
                <Link
                  key={tool.title}
                  to={tool.href}
                  className="group rounded-2xl border border-stone-200 bg-[#FFF9F2] p-5 transition-colors hover:border-orange-600/40 hover:bg-white"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-600/10 text-orange-700 group-hover:bg-orange-600 group-hover:text-white">
                    <tool.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 font-semibold">{tool.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">{tool.text}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Websites that start finished</h2>
              <p className="mt-3 leading-relaxed text-stone-600">
                Every template now opens with five pages and ten sections on each page. Home, About,
                Services, Work and Contact are already there, with room to add your own pages and
                sections. Pick a look, change the words, and publish when it feels right.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-stone-700">
                {[
                  "Five pages in every template, ten sections per page",
                  "Colours and fonts you can change in the editor",
                  "Contact forms, WhatsApp button and simple plugins",
                  "The assistant can draft the first version of your copy",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/auth/register"
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-stone-900 px-6 py-3 font-semibold text-white hover:bg-stone-800"
              >
                Try the website builder <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl border border-stone-200 bg-white p-6">
                <p className="flex items-center gap-2 font-semibold">
                  <Megaphone className="h-5 w-5 text-orange-600" /> Ahbee Advertising
                </p>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  Upload a product, service, brand or business once. When it fits the conversation,
                  it can appear as a clearly labelled sponsored card between blocks of text, the
                  same way people now see ads inside chat answers.
                </p>
              </div>
              {shownAds[1] && <AdCard ad={shownAds[1]} className="bg-white" />}
              <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm leading-relaxed text-stone-600">
                <p className="font-semibold text-stone-900">Simple sign in for connections</p>
                <p className="mt-2">
                  Click Connect, choose Google, Facebook, Instagram, TikTok, LinkedIn or email, and
                  sign in there. No forms to fill in here, and no waiting for approvals.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-orange-900/10 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight">Simple pricing</h2>
              <p className="mt-3 text-stone-600">
                Start free. Upgrade when you need more room for campaigns, connections and reports.
              </p>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {(["free", "growth", "business_pro"] as const).map((key) => (
                <div
                  key={key}
                  className={`rounded-3xl border p-6 ${
                    key === "growth"
                      ? "border-orange-600/40 bg-[#FFF9F2] shadow-[0_16px_40px_rgba(124,45,18,0.10)]"
                      : "border-stone-200 bg-white"
                  }`}
                >
                  <h3 className="font-semibold">{PLAN_LABELS[key]}</h3>
                  <p className="mt-2 text-3xl font-bold">
                    {PLAN_PRICES[key]}
                    <span className="text-sm font-normal text-stone-500"> / month</span>
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-stone-600">
                    {key !== "free" && <li className="flex gap-2"><Check className="h-4 w-4 text-orange-600" /> Everything in the plan below</li>}
                    {PLAN_FEATURES[key].map((f) => (
                      <li key={f} className="flex gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /> {f}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/auth/register"
                    className={`mt-6 block rounded-full py-3 text-center font-semibold ${
                      key === "growth"
                        ? "bg-orange-600 text-white hover:bg-orange-700"
                        : "border border-stone-300 text-stone-800 hover:border-stone-400"
                    }`}
                  >
                    {key === "free" ? "Start free" : `Choose ${PLAN_LABELS[key]}`}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <div className="rounded-3xl bg-stone-900 px-6 py-10 text-center text-white sm:px-10">
            <h2 className="text-3xl font-bold tracking-tight">Bring your next campaign to life</h2>
            <p className="mx-auto mt-3 max-w-xl text-stone-300">
              Create an account, connect the tools you already use, and let the assistant help with
              the first draft.
            </p>
            <Link
              to="/auth/register"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-orange-600 px-7 py-3.5 font-semibold text-white hover:bg-orange-500"
            >
              Create your free account <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-orange-900/10 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-stone-500 sm:flex-row">
          <p className="font-semibold text-stone-800">Ahbee AI</p>
          <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            <Link to="/terms" className="hover:text-orange-700">Terms</Link>
            <Link to="/privacy-policy" className="hover:text-orange-700">Privacy</Link>
            <Link to="/refund-policy" className="hover:text-orange-700">Refunds</Link>
            <Link to="/pricing" className="hover:text-orange-700">Pricing</Link>
          </nav>
          <p>
            By{" "}
            <a href="https://ahbeeagency.com" className="font-medium text-orange-700 hover:underline">
              Ahbee Agency
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
