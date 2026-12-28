"use client";

import { Outlet } from "react-router-dom";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { SidebarNav } from "./sidebar";
import { Header } from "./header";

export function MainLayout() {
  return (
    <SidebarProvider>
      <SidebarNav />
      <SidebarInset className="min-h-0 h-svh min-w-0 w-full">
        <Header />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
