"use client";

import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Bell, Sun, Moon, Menu, User } from "lucide-react";
import { cn } from "@/lib/utils";

export function Header() {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const location = useLocation();

  return (
    <header className="sticky top-0 z-20 border-b border-background bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex items-center justify-between px-6 py-3">
        <div className="flex items-center gap-4">
          <button className="md:hidden p-2 text-foreground/60 hover:text-foreground rounded-md">
            <Menu className="w-5 h-5" />
          </button>
          <span className="hidden sm:block text-sm font-semibold text-foreground">
            Ahbee Studio
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-xs font-medium text-muted-foreground">Online</span>
          </div>

          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 p-2 text-foreground/60 hover:text-foreground rounded-md transition-colors"
            >
              <User className="w-5 h-5" />
              <span className="hidden sm:block text-sm font-medium">Account</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}