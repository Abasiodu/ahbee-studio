"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED_KEY = "ahbee-pwa-install-dismissed";

/**
 * Floating "Install app" prompt. Shows only when the browser offers the
 * install event (Chrome/Edge/Android) and the user hasn't dismissed it.
 * On iOS Safari (no install event) it stays hidden; users can add the app
 * via Share → "Add to Home Screen".
 */
export function PwaInstallPrompt({ className }: { className?: string }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.localStorage.getItem(DISMISSED_KEY)) return;
    // Already running as an installed app — nothing to prompt.
    if (window.matchMedia("(display-mode: standalone)").matches) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setVisible(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Storage unavailable (private mode) — just hide for this session.
    }
  };

  const install = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setVisible(false);
    if (choice.outcome === "dismissed") {
      try {
        window.localStorage.setItem(DISMISSED_KEY, "1");
      } catch {
        // Ignore storage errors.
      }
    }
  };

  if (!visible || !deferredPrompt) return null;

  return (
    <div
      className={cn(
        "fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-orange-500/30 bg-background p-4 shadow-lg sm:left-auto sm:right-4 sm:mx-0",
        className
      )}
      role="dialog"
      aria-label="Install Ahbee AI app"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-base font-bold text-white">
        A
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Install Ahbee AI</p>
        <p className="text-xs text-muted-foreground">
          Add it to your home screen for quick access, even offline.
        </p>
      </div>
      <Button size="sm" onClick={install} className="shrink-0 bg-orange-600 hover:bg-orange-700">
        <Download className="mr-1.5 h-4 w-4" />
        Install
      </Button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install prompt"
        className="shrink-0 rounded-full p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
