import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

type LegalLayoutProps = {
  title: string;
  lastUpdated: string;
  children: ReactNode;
};

/**
 * Shared shell for the public legal pages (Terms, Privacy, Refund Policy).
 * Matches the public landing page branding: dark navy background, orange
 * accent, rounded cards. No auth required — these routes are public.
 */
export function LegalLayout({ title, lastUpdated, children }: LegalLayoutProps) {
  return (
    <div className="min-h-screen bg-background">
      <nav className="border-b border-border bg-background/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center">
                <span className="text-white font-bold text-sm">A</span>
              </div>
              <span className="text-xl font-bold tracking-tight">Ahbee AI</span>
            </Link>
            <div className="flex items-center gap-6">
              <Link
                to="/auth/login"
                className="text-sm font-medium text-foreground hover:text-orange-600 transition-colors"
              >
                Sign in
              </Link>
              <Link
                to="/auth/register"
                className="text-sm font-medium text-orange-600 hover:text-orange-500 transition-colors"
              >
                Get started
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <main className="px-4 sm:px-6 py-10 sm:py-16">
        <div className="mx-auto max-w-3xl">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-orange-600 transition-colors mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to home
          </Link>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-3">{title}</h1>
          <p className="text-sm text-muted-foreground mb-10">Last updated: {lastUpdated}</p>

          <div className="rounded-2xl border border-border bg-card p-6 sm:p-10 shadow-sm">
            <div className="space-y-8 text-[15px] leading-relaxed text-foreground/90 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_h2]:mb-3 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-foreground [&_h3]:mb-2 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_ul]:mb-3 [&_a]:text-orange-600 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-orange-500">
              {children}
            </div>
          </div>

          <nav className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
            <Link to="/terms" className="text-muted-foreground hover:text-orange-600 transition-colors">
              Terms of Service
            </Link>
            <Link to="/privacy-policy" className="text-muted-foreground hover:text-orange-600 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/refund-policy" className="text-muted-foreground hover:text-orange-600 transition-colors">
              Refund Policy
            </Link>
          </nav>
        </div>
      </main>

      <footer className="border-t border-border py-12 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-orange-500 flex items-center justify-center">
              <span className="text-white font-bold text-xs">A</span>
            </div>
            <span className="font-bold">Ahbee AI</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Developed by{" "}
            <a href="https://ahbeeagency.com" className="text-orange-600 hover:underline">
              Ahbee Agency
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
