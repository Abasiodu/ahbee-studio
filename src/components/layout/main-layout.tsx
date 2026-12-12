"use client";

import { Outlet } from "react-router-dom";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SidebarNav } from "./sidebar";
import { Header } from "./header";

export function MainLayout() {
  return (
    <SidebarProvider>
      <SidebarNav />
      <SidebarInset className="min-h-0 h-svh">
        <Header />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
