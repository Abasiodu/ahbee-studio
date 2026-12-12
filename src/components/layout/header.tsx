"use client";

import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell, User, LogOut } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";

const pageTitles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/ai-assistant": "AI Marketing Assistant",
  "/content-generator": "AI Content Generator",
  "/seo-audit": "SEO Audit",
  "/clients": "Client Management",
  "/website-builder": "Website Builder",
  "/email-marketing": "Email Marketing",
  "/reports": "Marketing Reports",
  "/integrations": "Integrations",
  "/settings": "Settings",
  "/auth/profile": "Profile & Settings",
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

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    await signOut();
    navigate("/auth/login");
  };

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex items-center justify-between px-4 sm:px-6 py-3">
        <div className="flex items-center gap-2">
          <SidebarTrigger className="text-foreground/70 hover:text-foreground" />
          <span className="text-sm font-semibold text-foreground">{title}</span>
        </div>

        <div className="flex items-center gap-3">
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
              <User className="w-5 h-5" />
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
                      navigate("/auth/profile");
                    }}
                  >
                    <User className="w-4 h-4" /> Profile &amp; Settings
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
