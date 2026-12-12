"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { formatDate, formatRelativeDate, cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  LayoutDashboard,
  Users,
  Search,
  FileText,
  Mail,
  Activity,
  Clock,
  TrendingUp,
  ArrowRight,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const statCards = [
  {
    title: "Total Clients",
    value: "0",
    icon: Users,
    color: "text-orange-500",
    bg: "bg-orange-500/10",
    description: "Clients managed",
  },
  {
    title: "Website Audits",
    value: "0",
    icon: Search,
    color: "text-blue-500",
    bg: "bg-blue-500/10",
    description: "SEO audits completed",
  },
  {
    title: "Content Generated",
    value: "0",
    icon: FileText,
    color: "text-purple-500",
    bg: "bg-purple-500/10",
    description: "AI content pieces",
  },
  {
    title: "Email Campaigns",
    value: "0",
    icon: Mail,
    color: "text-green-500",
    bg: "bg-green-500/10",
    description: "Active campaigns",
  },
];

export default function Dashboard() {
  const { user, profile } = useAuth();
  const [stats, setStats] = useState({
    clients: 0,
    seoAudits: 0,
    content: 0,
    campaigns: 0,
  });
  const [recentActivities, setRecentActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    loadStats();
    loadRecentActivities();
  }, [user]);

  // Failsafe: never leave the dashboard stuck on the spinner.
  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 5000);
    return () => window.clearTimeout(t);
  }, []);

  const loadStats = async () => {
    const [clientsRes, seoRes, contentRes, campaignsRes] = await Promise.all([
      supabase.from("clients").select("*", { count: "exact", head: true }).eq("user_id", user!.id),
      supabase.from("seo_audits").select("*", { count: "exact", head: true }).eq("user_id", user!.id),
      supabase.from("generated_content").select("*", { count: "exact", head: true }).eq("user_id", user!.id),
      supabase.from("email_campaigns").select("*", { count: "exact", head: true }).eq("user_id", user!.id),
    ]);

    setStats({
      clients: (clientsRes.count as number) || 0,
      seoAudits: (seoRes.count as number) || 0,
      content: (contentRes.count as number) || 0,
      campaigns: (campaignsRes.count as number) || 0,
    });
    setLoading(false);
  };

  const loadRecentActivities = async () => {
    if (!user) return;
    const activities: any[] = [];

    const clientsRes = await supabase
      .from("clients")
      .select("name, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3);

    const seoRes = await supabase
      .from("seo_audits")
      .select("url, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3);

    const contentRes = await supabase
      .from("generated_content")
      .select("topic, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3);

    clientsRes.data?.forEach((c) => activities.push({ type: "client", title: `New client: ${c.name}`, date: c.created_at }));
    seoRes.data?.forEach((s) => activities.push({ type: "seo", title: `SEO audit: ${s.url}`, date: s.created_at }));
    contentRes.data?.forEach((c) => activities.push({ type: "content", title: `Content: ${c.topic}`, date: c.created_at }));

    activities.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setRecentActivities(activities.slice(0, 6));
  };

  const chartData = [
    { name: "Mon", clients: 2, audits: 1 },
    { name: "Tue", clients: 3, audits: 2 },
    { name: "Wed", clients: 1, audits: 3 },
    { name: "Thu", clients: 4, audits: 2 },
    { name: "Fri", clients: 3, audits: 4 },
    { name: "Sat", clients: 2, audits: 1 },
    { name: "Sun", clients: 1, audits: 2 },
  ];

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">
            Welcome back{profile?.full_name ? `, ${profile.full_name}` : ""}. Here's what's happening with your marketing activities.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">Today</Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
              <div className={cn("p-2 rounded-lg", stat.bg)}>
                <stat.icon className={cn("w-5 h-5", stat.color)} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold">{stat.value}</span>
              </div>
              <CardDescription className="text-xs">{stat.description}</CardDescription>
            </CardContent>
            <CardFooter>
              <ButtonLink href={`/${stat.title.toLowerCase().replace(" ", "-")}`}>
                View all <ArrowRight className="w-3 h-3 ml-1" />
              </ButtonLink>
            </CardFooter>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Activity Overview</CardTitle>
            <CardDescription>Clients and audits over the past 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="clients" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="audits" fill="#F97316" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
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
                    <div>
                      <p className="text-sm font-medium">{activity.title}</p>
                      <p className="text-xs text-muted-foreground">{formatRelativeDate(activity.date)}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Clock className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p>No recent activities</p>
                  <p className="text-xs mt-2">Start by adding clients, running SEO audits, or generating content.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <QuickActionCard
          title="AI Assistant"
          description="Get marketing advice and strategies"
          icon={LayoutDashboard}
          href="/ai-assistant"
        />
        <QuickActionCard
          title="Content Generator"
          description="Create social media and blog content"
          icon={FileText}
          href="/content-generator"
        />
        <QuickActionCard
          title="SEO Audit"
          description="Analyze any website for SEO"
          icon={Search}
          href="/seo-audit"
        />
      </div>
    </div>
  );
}

function ButtonLink({ children, href }: { children: React.ReactNode; href: string }) {
  return (
    <a href={href} className="text-sm text-orange-600 hover:text-orange-500 flex items-center gap-1">
      {children}
    </a>
  );
}

function QuickActionCard({ title, description, icon: Icon, href }: { title: string; description: string; icon: any; href: string }) {
  return (
    <Card onClick={() => {}} className="cursor-pointer hover:border-orange-500/50 transition-colors group">
      <CardContent className="p-5">
        <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-500 group-hover:bg-orange-500 group-hover:text-white transition-colors">
          <Icon className="w-5 h-5" />
        </div>
        <h3 className="font-semibold mt-4 mb-1">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}