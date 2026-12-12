"use client";

import * as React from "react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";

const navigation = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "AI Assistant", url: "/ai-assistant", icon: Bot },
  { title: "Content Generator", url: "/content-generator", icon: FileText },
  { title: "SEO Audit", url: "/seo-audit", icon: Search },
  { title: "Clients", url: "/clients", icon: Users },
  { title: "Website Builder", url: "/website-builder", icon: Globe },
  { title: "Email Marketing", url: "/email-marketing", icon: Mail },
  { title: "Reports", url: "/reports", icon: BarChart3 },
  { title: "Integrations", url: "/integrations", icon: Mail },
  { title: "Settings", url: "/settings", icon: Settings },
];

export function SidebarNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const [open, setOpen] = useState(true);

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth/login");
  };

  return (
    <SidebarProvider defaultOpen={true} open={open} onOpenChange={setOpen}>
      <Sidebar className="h-full w-64 border-r border-border bg-sidebar">
        <SidebarTrigger className="p-1 m-1" />
        <SidebarContent>
          <SidebarHeader className="flex items-center gap-2 px-4 py-6">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center">
                <span className="text-white font-bold text-sm">A</span>
              </div>
              <span className="text-xl font-bold tracking-tight text-sidebar-foreground">
                Ahbee Studio
              </span>
            </div>
          </SidebarHeader>

          <SidebarGroup>
            <SidebarMenu>
              {navigation.map((item) => {
                const isActive = location.pathname === item.url;
                return (
                  <SidebarMenuItem
                    key={item.title}
                    className={cn(isActive ? "bg-accent text-accent-foreground" : "")}
                  >
                    <SidebarMenuButton asChild isActive={isActive}>
                      <Link
                        to={item.url}
                        className="flex items-center gap-3 w-full px-3 py-2 text-sm font-medium transition-colors"
                      >
                        <item.icon className="w-4 h-4 shrink-0" />
                        {item.title}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="px-4 py-4 border-t border-border">
          <div
            className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-sidebar-foreground hover:bg-accent rounded-lg cursor-pointer transition-colors"
            onClick={() => navigate("/auth/profile")}
          >
            <Users className="w-4 h-4 shrink-0" />
            Profile
          </div>
          <div
            className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-sidebar-foreground hover:bg-accent rounded-lg cursor-pointer transition-colors"
            onClick={handleSignOut}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Sign out
          </div>
        </SidebarFooter>
      </Sidebar>
    </SidebarProvider>
  );
}