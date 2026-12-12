"use client";

import { Outlet } from "react-router-dom";
import { SidebarNav } from "./sidebar";
import { Header } from "./header";

export function MainLayout() {
  return (
    <div className="flex h-screen bg-background">
      <SidebarNav />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}