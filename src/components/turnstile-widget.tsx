import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";

type TurnstileApi = {
  render: (target: HTMLElement, options: {
    sitekey: string;
    theme: "light" | "dark";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="challenges.cloudflare.com/turnstile"]');
    const script = existing || document.createElement("script");
    const loaded = () => window.turnstile ? resolve() : reject(new Error("Turnstile failed to load"));
    script.addEventListener("load", loaded, { once: true });
    script.addEventListener("error", () => reject(new Error("Turnstile failed to load")), { once: true });
    if (!existing) {
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    } else if (window.turnstile) {
      resolve();
    }
  }).catch((error) => {
    scriptPromise = null;
    throw error;
  });
  return scriptPromise;
}

export function TurnstileWidget({ onToken, onExpired, resetSignal = 0 }: { onToken: (token: string | null) => void; onExpired?: () => void; resetSignal?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const onExpiredRef = useRef(onExpired);
  onTokenRef.current = onToken;
  onExpiredRef.current = onExpired;
  const [loadError, setLoadError] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const { resolvedTheme } = useTheme();
  const widgetTheme = resolvedTheme === "dark" ? "dark" : "light";
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

  useEffect(() => {
    let active = true;
    if (!siteKey || !containerRef.current) return;
    void loadTurnstile().then(() => {
      if (!active || !containerRef.current || !window.turnstile) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: widgetTheme,
        callback: (token) => { onTokenRef.current(token); setLoadError(false); },
        "expired-callback": () => { onTokenRef.current(null); onExpiredRef.current?.(); },
        "error-callback": () => { onTokenRef.current(null); setLoadError(true); return true; },
      });
    }).catch(() => { if (active) setLoadError(true); });
    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    };
  }, [siteKey, widgetTheme, retryVersion]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
      onTokenRef.current(null);
      setLoadError(false);
    }
  }, [resetSignal]);

  return (
    <div className="min-w-0 overflow-hidden" aria-live="polite">
      <div className="mx-auto w-fit max-w-full origin-center [@media(max-width:380px)]:scale-[0.72]">
        <div ref={containerRef} />
      </div>
      {!siteKey && <p role="alert" className="mt-2 text-center text-sm text-destructive">Security verification is not configured. Please try again later.</p>}
      {loadError && <div className="mt-2 text-center"><p role="alert" className="text-sm text-destructive">Security verification could not load. Check your connection and retry.</p><button type="button" className="mt-1 text-sm font-medium text-primary underline underline-offset-4" onClick={() => { setLoadError(false); setRetryVersion((value) => value + 1); }}>Retry security check</button></div>}
    </div>
  );
}

export function captchaErrorMessage(message: string) {
  if (/expired|timeout|already.*used|duplicate/i.test(message)) return "Security verification expired. Please try again.";
  if (/captcha|turnstile/i.test(message)) return "Security verification failed. Please complete it again.";
  return message;
}
