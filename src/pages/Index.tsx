import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PLAN_FEATURES, PLAN_LABELS, PLAN_PRICES } from "@/lib/plans";
import {
  ArrowRight,
  Bot,
  FileText,
  Search,
  Users,
  Mail,
  Globe,
  BarChart3,
  Send,
  Settings,
} from "lucide-react";

export default function Index() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Link to="/dashboard" className="block p-4 text-center">
      Go to Dashboard →
    </Link>;
  }

  const features = [
    {
      icon: Bot,
      title: "AI Marketing Assistant",
      description: "Get AI-powered marketing advice, strategies, and recommendations.",
    },
    {
      icon: FileText,
      title: "Content Generator",
      description: "Create social media posts, blog articles, and ad copy with AI.",
    },
    {
      icon: Search,
      title: "SEO Audit Tool",
      description: "Analyze any website for SEO performance and get recommendations.",
    },
    {
      icon: Users,
      title: "Client Management",
      description: "Manage clients, track status, and record important details.",
    },
    {
      icon: Globe,
      title: "Website Builder",
      description: "Create websites with AI-generated copy and visual editor.",
    },
    {
      icon: Mail,
      title: "Email Marketing",
      description: "Create email campaigns and newsletters with AI assistance.",
    },
    {
      icon: BarChart3,
      title: "Marketing Reports",
      description: "Track performance and generate AI-powered insights.",
    },
    {
      icon: Send,
      title: "Integrations",
      description: "Connect Google Analytics, Facebook, Instagram, TikTok, LinkedIn and more.",
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <nav className="border-b border-border bg-background/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center">
                <span className="text-white font-bold text-sm">A</span>
              </div>
              <span className="text-xl font-bold tracking-tight">Ahbee AI</span>
            </div>
            <div className="flex items-center gap-6">
              <Link
                to="/auth/login"
                className="text-sm font-medium text-foreground hover:text-orange-600 transition-colors"
              >
                Sign in
              </Link>
              <Link
                to="/auth/register"
                className="text-sm font-medium text-orange-600 hover:text-orange-500 transition-colors"
              >
                Get started
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <div className="relative overflow-hidden py-20 px-6">
        <div className="max-w-7xl mx-auto text-center">
          <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-6">
            Ahbee AI
          </h1>
          <p className="text-xl md:text-2xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            AI-powered digital marketing and agency management platform built by
            <a href="https://ahbeeagency.com" className="text-orange-600 hover:underline font-medium">Ahbee Agency</a>.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              to="/auth/register"
              className="px-8 py-4 bg-orange-500 text-white rounded-xl font-semibold hover:bg-orange-600 transition-colors"
            >
              Start Free Trial
            </Link>
            <Link
              to="/auth/login"
              className="px-8 py-4 border border-border rounded-xl font-semibold hover:bg-accent transition-colors"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>

      <div className="py-20 px-6 border-t border-border">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-3xl font-bold mb-4 text-center">Simple plans that grow with your agency</h2>
          <p className="text-center text-muted-foreground mb-12 max-w-2xl mx-auto">
            Start free with the basic website builder, limited AI usage, the AI assistant,
            dashboard, clients and reports. Upgrade to Growth for premium email marketing and
            marketing integrations — or Business Pro for SEO audits and website visibility
            analysis.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
            {(
              [
                { key: "free" as const, name: PLAN_LABELS.free, price: PLAN_PRICES.free },
                { key: "growth" as const, name: PLAN_LABELS.growth, price: PLAN_PRICES.growth },
                {
                  key: "business_pro" as const,
                  name: PLAN_LABELS.business_pro,
                  price: PLAN_PRICES.business_pro,
                },
              ]
            ).map((tier) => (
              <div
                key={tier.key}
                className={`p-6 rounded-xl border bg-card ${
                  tier.key === "business_pro"
                    ? "border-orange-500/60 shadow-lg shadow-orange-500/10"
                    : "border-border"
                }`}
              >
                <h3 className="font-semibold text-lg">{tier.name}</h3>
                <p className="text-3xl font-bold mt-2">
                  {tier.price}
                  <span className="text-base font-normal text-muted-foreground">/month</span>
                </p>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {tier.key === "growth" && <li>✓ Everything in Free</li>}
                  {PLAN_FEATURES[tier.key].map((f) => (
                    <li key={f}>✓ {f}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <h2 className="text-3xl font-bold mb-12 text-center">Everything you need to manage your marketing</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature) => (
              <div key={feature.title} className="p-6 rounded-xl border border-border bg-card hover:border-orange-500/50 transition-colors">
                <div className="w-12 h-12 rounded-lg bg-orange-500/10 flex items-center justify-center mb-4 text-orange-500">
                  <feature.icon className="w-6 h-6" />
                </div>
                <h3 className="font-semibold mb-2">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <footer className="border-t border-border py-12 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-orange-500 flex items-center justify-center">
              <span className="text-white font-bold text-xs">A</span>
            </div>
            <span className="font-bold">Ahbee AI</span>
          </div>
          <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
            <Link to="/terms" className="text-muted-foreground hover:text-orange-600 transition-colors">
              Terms of Service
            </Link>
            <Link to="/privacy-policy" className="text-muted-foreground hover:text-orange-600 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/refund-policy" className="text-muted-foreground hover:text-orange-600 transition-colors">
              Refund Policy
            </Link>
          </nav>
          <p className="text-xs text-muted-foreground">
            Developed by <a href="https://ahbeeagency.com" className="text-orange-600 hover:underline">Ahbee Agency</a>
          </p>
        </div>
      </footer>
    </div>
  );
}