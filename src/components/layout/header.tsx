"use client";

import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, User, LogOut, Settings, CreditCard } from "lucide-react";
import { AhbeeLogo } from "@/components/ahbee-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { PlanBadge } from "@/components/subscription/plan-badge";

const pageTitles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/wallet": "Affiliate Wallet",
  "/wallet/transactions": "Transaction History",
  "/ai-assistant": "AI Marketing Assistant",
  "/content-generator": "AI Content Generator",
  "/seo-audit": "SEO Audit",
  "/clients": "Client Management",
  "/website-builder": "Website Builder",
  "/email-marketing": "Email Campaign",
  "/reports": "Marketing Reports",
  "/profile": "Profile",
  "/settings": "Settings",
  "/pricing": "Pricing",
  "/brand-spotlight": "Ahbee Advertising",
};

export function Header() {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();

  const title = pageTitles[location.pathname] || "Ahbee AI";

  useEffect(() => {
    document.title = `${title} · Ahbee AI`;
  }, [title]);
  const displayName =
    profile?.full_name ||
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
    user?.email ||
    "Account";

  const initials =
    displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "A";

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    await signOut();
    navigate("/auth/login");
  };

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {location.pathname !== "/dashboard" && (
            <button
              type="button"
              aria-label="Go back"
              title="Go back"
              onClick={() => {
                const index = window.history.state?.idx;
                if (typeof index === "number" && index > 0) navigate(-1);
                else navigate("/dashboard");
              }}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground/70 transition hover:bg-accent hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <SidebarTrigger className="shrink-0 text-foreground/70 hover:text-foreground" />
          <AhbeeLogo className="hidden h-8 w-auto sm:block" />
          <span className="min-w-0 truncate text-sm font-semibold text-foreground">{title}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <PlanBadge className="hidden sm:inline-flex" />

          <div className="hidden md:flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-xs font-medium text-muted-foreground">Online</span>
          </div>

          <button
            className="p-2 text-foreground/60 hover:text-foreground rounded-md transition-colors"
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell className="w-5 h-5" />
          </button>

          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 p-2 text-foreground/60 hover:text-foreground rounded-md transition-colors"
            >
              <Avatar className="h-8 w-8">
                {profile?.avatar_url ? (
                  <AvatarImage src={profile.avatar_url} alt={displayName} />
                ) : null}
                <AvatarFallback className="bg-orange-500/10 text-xs font-semibold text-orange-600">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="hidden sm:block text-sm font-medium max-w-[160px] truncate">
                {displayName}
              </span>
            </button>
            {userMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setUserMenuOpen(false)}
                />
                <div className="absolute right-0 top-full mt-2 z-20 w-56 rounded-lg border border-border bg-popover text-popover-foreground shadow-lg p-1">
                  <div className="px-3 py-2 border-b border-border">
                    <p className="text-sm font-medium truncate">{displayName}</p>
                    {user?.email && (
                      <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    )}
                  </div>
                  <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-accent transition-colors"
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate("/profile");
                    }}
                  >
                    <User className="w-4 h-4" /> Profile
                  </button>
                  <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-accent transition-colors"
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate("/settings");
                    }}
                  >
                    <Settings className="w-4 h-4" /> Settings
                  </button>
                  <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-accent transition-colors"
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate("/pricing");
                    }}
                  >
                    <CreditCard className="w-4 h-4" /> Pricing &amp; plans
                  </button>
                  <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-accent transition-colors"
                    onClick={handleSignOut}
                  >
                    <LogOut className="w-4 h-4" /> Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
