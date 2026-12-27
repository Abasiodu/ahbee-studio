"use client";

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AhbeeLogo } from "@/components/ahbee-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Bot,
  FileText,
  Search,
  Users,
  Mail,
  BarChart3,
  Settings,
  LogOut,
  Globe,
  Lock,
  Sparkles,
  Megaphone,
  MessageCircle,
  Gift,
  WalletCards,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { useSubscription } from "@/hooks/useSubscription";
import {
  FEATURE_MIN_PLAN,
  PLAN_LABELS,
  type FeatureKey,
  type PlanTier,
} from "@/lib/plans";

type NavItem = {
  title: string;
  url: string;
  icon: any;
  feature?: FeatureKey;
};

const navigation: NavItem[] = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Affiliate Wallet", url: "/wallet", icon: WalletCards },
  { title: "AI Assistant", url: "/ai-assistant", icon: Bot },
  { title: "Content Generator", url: "/content-generator", icon: FileText },
  { title: "SEO Audit", url: "/seo-audit", icon: Search, feature: "seo_audits" },
  { title: "Clients", url: "/clients", icon: Users },
  { title: "Website Builder", url: "/website-builder", icon: Globe },
  { title: "Email Marketing", url: "/email-marketing", icon: Mail, feature: "email_marketing" },
  { title: "Reports", url: "/reports", icon: BarChart3 },
  { title: "Ahbee Advertising", url: "/brand-spotlight", icon: Megaphone, feature: "brand_spotlight" },
  { title: "Chat Room", url: "/chat", icon: MessageCircle, feature: "community_chat" },
  { title: "Affiliate Program", url: "/referrals", icon: Gift, feature: "referrals" },
  { title: "Profile", url: "/profile", icon: Users },
  { title: "Settings", url: "/settings", icon: Settings },
];

function requiredPlanLabel(feature?: FeatureKey): string | null {
  if (!feature) return null;
  const required: PlanTier = FEATURE_MIN_PLAN[feature];
  return required === "free" ? null : PLAN_LABELS[required];
}

export function SidebarNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const { plan, loading: planLoading, hasFeature } = useSubscription();
  const [affiliateAccess, setAffiliateAccess] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkAffiliateAccess() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const response = await fetch("/api/wallet/access", { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (active) setAffiliateAccess(response.ok);
    }
    setAffiliateAccess(false);
    if (user?.id) void checkAffiliateAccess();
    return () => { active = false; };
  }, [user?.id]);

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth/login");
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-4 py-4 group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <AhbeeLogo className="h-14 group-data-[collapsible=icon]:h-10" />
          <span className="text-xl font-bold tracking-tight text-sidebar-foreground group-data-[collapsible=icon]:hidden">
            Ahbee AI
          </span>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {navigation.filter((item) => item.url !== "/wallet" || affiliateAccess).map((item) => {
              const isActive = location.pathname === item.url;
              const locked = !planLoading && !!item.feature && !hasFeature(item.feature);
              const requiredLabel = locked ? requiredPlanLabel(item.feature) : null;
              return (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    tooltip={locked && requiredLabel ? `${item.title}: ${requiredLabel} plan` : item.title}
                  >
                    <Link
                      to={item.url}
                      className="flex items-center gap-3 w-full px-3 py-2 text-sm font-medium transition-colors"
                    >
                      <item.icon className="w-4 h-4 shrink-0" />
                      <span className="group-data-[collapsible=icon]:hidden flex-1">
                        {item.title}
                      </span>
                      {locked && (
                        <span className="group-data-[collapsible=icon]:hidden flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-orange-500">
                          <Lock className="w-3 h-3" />
                          {requiredLabel}
                        </span>
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="px-4 py-4 border-t border-border">
        {!planLoading && plan === "free" && (
          <div
            className="mb-3 flex items-center gap-3 px-3 py-2.5 rounded-lg bg-orange-500/10 text-orange-600 cursor-pointer transition-colors hover:bg-orange-500/20"
            onClick={() => navigate("/pricing")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter") navigate("/pricing");
            }}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="group-data-[collapsible=icon]:hidden text-sm font-medium">
              Upgrade to Growth ($5/mo)
            </span>
          </div>
        )}
        {!planLoading && plan === "growth" && (
          <div
            className="mb-3 flex items-center gap-3 px-3 py-2.5 rounded-lg bg-orange-500/10 text-orange-600 cursor-pointer transition-colors hover:bg-orange-500/20"
            onClick={() => navigate("/pricing")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter") navigate("/pricing");
            }}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="group-data-[collapsible=icon]:hidden text-sm font-medium">
              Upgrade to Business Pro ($10/mo)
            </span>
          </div>
        )}
        <div
          className={cn(
            "flex items-center gap-3 px-3 py-2 text-sm font-medium text-sidebar-foreground hover:bg-accent rounded-lg cursor-pointer transition-colors",
            location.pathname === "/profile" && "bg-accent text-accent-foreground"
          )}
          onClick={() => navigate("/profile")}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">Profile</span>
        </div>
        <div
          className={cn(
            "flex items-center gap-3 px-3 py-2 text-sm font-medium text-sidebar-foreground hover:bg-accent rounded-lg cursor-pointer transition-colors",
            location.pathname === "/settings" && "bg-accent text-accent-foreground"
          )}
          onClick={() => navigate("/settings")}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">Settings</span>
        </div>
        <div
          className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-sidebar-foreground hover:bg-accent rounded-lg cursor-pointer transition-colors"
          onClick={handleSignOut}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">Sign out</span>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
