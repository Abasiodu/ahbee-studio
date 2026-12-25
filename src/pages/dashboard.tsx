"use client";

import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { formatRelativeDate, cn } from "@/lib/utils";
import { useSubscription } from "@/hooks/useSubscription";
import { PLAN_LABELS, PLAN_PRICES } from "@/lib/plans";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { WalletOverview } from "@/components/wallet-overview";
import { DashboardAdCarousel } from "@/components/dashboard-ad-carousel";
import { Badge } from "@/components/ui/badge";
import {
  LayoutDashboard,
  Users,
  Search,
  FileText,
  Mail,
  Clock,
  ArrowRight,
  Bot,
  Globe,
  BarChart3,
  AlertTriangle,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const statCardDefs = [
  {
    title: "Total Clients",
    key: "clients" as const,
    icon: Users,
    color: "text-orange-500",
    bg: "bg-orange-500/10",
    description: "Clients managed",
    href: "/clients",
  },
  {
    title: "Website Audits",
    key: "seoAudits" as const,
    icon: Search,
    color: "text-blue-500",
    bg: "bg-blue-500/10",
    description: "SEO audits completed",
    href: "/seo-audit",
  },
  {
    title: "Content Generated",
    key: "content" as const,
    icon: FileText,
    color: "text-purple-500",
    bg: "bg-purple-500/10",
    description: "AI content pieces saved",
    href: "/content-generator",
  },
  {
    title: "Email Campaigns",
    key: "campaigns" as const,
    icon: Mail,
    color: "text-green-500",
    bg: "bg-green-500/10",
    description: "Campaigns created",
    href: "/email-marketing",
  },
];

const quickActions = [
  {
    title: "AI Assistant",
    description: "Get marketing advice and strategies",
    icon: Bot,
    href: "/ai-assistant",
  },
  {
    title: "Content Generator",
    description: "Create social media and blog content",
    icon: FileText,
    href: "/content-generator",
  },
  {
    title: "SEO Audit",
    description: "Analyze any website for SEO",
    icon: Search,
    href: "/seo-audit",
  },
  {
    title: "Website Builder",
    description: "Draft website copy with AI",
    icon: Globe,
    href: "/website-builder",
  },
  {
    title: "Email Marketing",
    description: "Build email campaigns and drafts",
    icon: Mail,
    href: "/email-marketing",
  },
  {
    title: "Reports",
    description: "Track performance and insights",
    icon: BarChart3,
    href: "/reports",
  },
];

type DayBucket = { label: string; clients: number; audits: number; content: number };

function greetingFor(date: Date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

function nextGreetingChange(date: Date) {
  const boundaryHours = [5, 12, 17];
  const boundaries = boundaryHours.map((hour) => {
    const boundary = new Date(date);
    boundary.setHours(hour, 0, 0, 0);
    if (boundary <= date) boundary.setDate(boundary.getDate() + 1);
    return boundary.getTime();
  });
  return Math.min(...boundaries) - date.getTime() + 50;
}

function buildLast14Days(
  clientDates: string[],
  auditDates: string[],
  contentDates: string[]
): DayBucket[] {
  const days: DayBucket[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      clients: clientDates.filter((x) => x.slice(0, 10) === key).length,
      audits: auditDates.filter((x) => x.slice(0, 10) === key).length,
      content: contentDates.filter((x) => x.slice(0, 10) === key).length,
    });
  }
  return days;
}

export default function Dashboard() {
  const { user, profile } = useAuth();
  const { plan, loading: planLoading, hasFeature } = useSubscription();
  const canSeeSeo = hasFeature("seo_audits");
  const canSeeCampaigns = hasFeature("email_marketing");
  const [stats, setStats] = useState({
    clients: 0,
    seoAudits: 0,
    content: 0,
    campaigns: 0,
  });
  const [recentActivities, setRecentActivities] = useState<any[]>([]);
  const [chartData, setChartData] = useState<DayBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localTime, setLocalTime] = useState(() => new Date());
  const displayName = profile?.full_name?.trim() || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim() || profile?.username?.trim() || "there";

  useEffect(() => {
    const timer = window.setTimeout(() => setLocalTime(new Date()), nextGreetingChange(localTime));
    return () => window.clearTimeout(timer);
  }, [localTime]);

  useEffect(() => {
    if (!user || planLoading) return;
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, planLoading]);

  const loadDashboard = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const since = new Date();
    since.setDate(since.getDate() - 14);
    const sinceIso = since.toISOString();

    const [clientsRes, seoRes, contentRes, campaignsRes, chartClients, chartAudits, chartContent] =
      await Promise.all([
        supabase.from("clients").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("seo_audits").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("generated_content").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("email_campaigns").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("clients").select("created_at").eq("user_id", user.id).gte("created_at", sinceIso),
        supabase.from("seo_audits").select("created_at").eq("user_id", user.id).gte("created_at", sinceIso),
        supabase.from("generated_content").select("created_at").eq("user_id", user.id).gte("created_at", sinceIso),
      ]);

    const firstError = clientsRes.error || seoRes.error || contentRes.error || campaignsRes.error;
    if (firstError) {
      setError(`Could not load your dashboard data: ${firstError.message}`);
    }

    setStats({
      // Clients are a Free feature — always surface the count.
      clients: clientsRes.count || 0,
      // SEO audit counts are Business Pro only — never surface them below.
      seoAudits: canSeeSeo ? seoRes.count || 0 : 0,
      content: contentRes.count || 0,
      // Email campaign counts are Growth+ only — never surface below.
      campaigns: canSeeCampaigns ? campaignsRes.count || 0 : 0,
    });

    setChartData(
      buildLast14Days(
        (chartClients.data || []).map((r: any) => r.created_at),
        canSeeSeo ? (chartAudits.data || []).map((r: any) => r.created_at) : [],
        (chartContent.data || []).map((r: any) => r.created_at)
      )
    );

    const activities: any[] = [];
    const [recentClients, recentSeo, recentContent] = await Promise.all([
      supabase.from("clients").select("name, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(3),
      supabase.from("seo_audits").select("url, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(3),
      supabase.from("generated_content").select("topic, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(3),
    ]);

    recentClients.data?.forEach((c) =>
      activities.push({ type: "client", title: `New client: ${c.name}`, date: c.created_at })
    );
    if (canSeeSeo) {
      recentSeo.data?.forEach((s) =>
        activities.push({ type: "seo", title: `SEO audit: ${s.url}`, date: s.created_at })
      );
    }
    recentContent.data?.forEach((c) =>
      activities.push({ type: "content", title: `Content: ${c.topic}`, date: c.created_at })
    );

    activities.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setRecentActivities(activities.slice(0, 6));
    setLoading(false);
  };

  if (loading || planLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  const hasChartActivity = chartData.some((d) => d.clients + d.audits + d.content > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-orange-600">Your dashboard</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{greetingFor(localTime)}, {displayName}!</h1>
          <p className="mt-1 text-muted-foreground">Welcome back to Ahbee AI. Ready to create something amazing today?</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">Last 14 days</Badge>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCardDefs
          .filter(
            (stat) =>
              (stat.key !== "seoAudits" || canSeeSeo) &&
              (stat.key !== "campaigns" || canSeeCampaigns)
          )
          .map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
              <div className={cn("p-2 rounded-lg", stat.bg)}>
                <stat.icon className={cn("w-5 h-5", stat.color)} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold">{stats[stat.key]}</span>
              </div>
              <CardDescription className="text-xs">{stat.description}</CardDescription>
            </CardContent>
            <CardFooter>
              <Link
                to={stat.href}
                className="text-sm text-orange-600 hover:text-orange-500 flex items-center gap-1"
              >
                View all <ArrowRight className="w-3 h-3 ml-1" />
              </Link>
            </CardFooter>
          </Card>
        ))}
      </div>

      <WalletOverview />
      <DashboardAdCarousel />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Activity Overview</CardTitle>
            <CardDescription>
              {canSeeSeo
                ? "Clients added, SEO audits run and content saved over the past 14 days"
                : "Clients added and content saved over the past 14 days"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hasChartActivity ? (
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="clients" name="Clients" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                    {canSeeSeo && (
                      <Bar dataKey="audits" name="SEO audits" fill="#F97316" radius={[4, 4, 0, 0]} />
                    )}
                    <Bar dataKey="content" name="Content saved" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-80 flex flex-col items-center justify-center text-center text-muted-foreground">
                <BarChart3 className="w-10 h-10 mb-3 opacity-40" />
                <p className="font-medium">No activity in the last 14 days</p>
                <p className="text-sm mt-1 max-w-sm">
                  {canSeeSeo
                    ? "Add a client, run an SEO audit or save generated content and it will appear here."
                    : "Add a client or save generated content and it will appear here."}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Activities</CardTitle>
            <CardDescription>Latest actions across your account</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {recentActivities.length > 0 ? (
                recentActivities.map((activity, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                      {activity.type === "client" && <Users className="w-4 h-4" />}
                      {activity.type === "seo" && <Search className="w-4 h-4" />}
                      {activity.type === "content" && <FileText className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{activity.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRelativeDate(activity.date)}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Clock className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p>No recent activities</p>
                  <p className="text-xs mt-2">
                    {canSeeSeo
                      ? "Start by adding clients, running SEO audits, or generating content."
                      : "Start by adding clients or generating content."}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-3">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions
            .filter(
              (action) =>
                (action.href !== "/seo-audit" || canSeeSeo) &&
                (action.href !== "/email-marketing" || canSeeCampaigns)
            )
            .map((action) => (
              <QuickActionCard key={action.title} {...action} />
            ))}
        </div>
        {!canSeeSeo && (
          <p className="mt-3 text-sm text-muted-foreground">
            SEO audits, website visibility analysis and SEO improvement recommendations are{" "}
            {PLAN_LABELS.business_pro} features ({PLAN_PRICES.business_pro}/month).{" "}
            <Link to="/pricing" className="font-medium text-orange-600 hover:underline">
              Upgrade to {PLAN_LABELS.business_pro}
            </Link>{" "}
            You are on the {PLAN_LABELS[plan]} plan.
          </p>
        )}
        {plan === "free" && (
          <p className="mt-3 text-sm text-muted-foreground">
            Premium email marketing is a {PLAN_LABELS.growth} feature ({PLAN_PRICES.growth}/month).{" "}
            <Link to="/pricing" className="font-medium text-orange-600 hover:underline">
              Upgrade to {PLAN_LABELS.growth}
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  );
}

function QuickActionCard({
  title,
  description,
  icon: Icon,
  href,
}: {
  title: string;
  description: string;
  icon: any;
  href: string;
}) {
  return (
    <Link to={href} className="block">
      <Card className="cursor-pointer hover:border-orange-500/50 transition-colors group h-full">
        <CardContent className="p-5">
          <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-500 group-hover:bg-orange-500 group-hover:text-white transition-colors">
            <Icon className="w-5 h-5" />
          </div>
          <h3 className="font-semibold mt-4 mb-1">{title}</h3>
          <p className="text-sm text-muted-foreground">{description}</p>
        </CardContent>
      </Card>
    </Link>
  );
}
