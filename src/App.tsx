import { AhbeeLogo } from "@/components/ahbee-logo";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { MainLayout } from "@/components/layout/main-layout";
import Dashboard from "./pages/dashboard";
import AIAssistant from "./pages/ai-assistant";
import ContentGenerator from "./pages/content-generator";
import SEOAudit from "./pages/seo-audit";
import ClientsPage from "./pages/clients";
import WebsiteBuilder from "./pages/website-builder";
import ReferralsPage from "./pages/referrals";
import { ChatRoom } from "@/components/chat/ChatRoom";
import { ChatInvitePage } from "@/pages/chat-invite";
import EmailMarketing from "./pages/email-marketing";
import ReportsPage from "./pages/reports";
import LoginPage from "./pages/auth/login";
import RegisterPage from "./pages/auth/register";
import ResetPasswordPage from "./pages/auth/reset-password";
import UpdatePasswordPage from "./pages/auth/update-password";
import AuthCallbackPage from "./pages/auth/callback";
import ProfilePage from "./pages/profile";
import SettingsPage from "./pages/settings";
import PricingPage from "./pages/pricing";
import BrandSpotlightPage from "./pages/brand-spotlight";
import WalletTransactionHistoryPage from "./pages/wallet-transaction-history";
import WalletPage from "./pages/wallet";
import AdminAffiliatesPage from "./pages/admin-affiliates";
import TermsPage from "./pages/legal/terms";
import PrivacyPolicyPage from "./pages/legal/privacy-policy";
import RefundPolicyPage from "./pages/legal/refund-policy";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { ErrorBoundary } from "@/components/error-boundary";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { FeatureGate } from "@/components/subscription/feature-gate";
import { SubscriptionProvider } from "@/hooks/useSubscription";
import type { FeatureKey } from "@/lib/plans";

const queryClient = new QueryClient();

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <AhbeeLogo className="h-12 w-auto" />
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500"></div>
        <p className="text-sm text-muted-foreground">Loading Ahbee AI…</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/auth/login" replace />;
  return <>{children}</>;
}

/**
 * Route-level plan gate. The page itself stays mounted (so existing
 * features are preserved); FeatureGate swaps in an upgrade prompt when
 * the user's plan does not include the feature. Server routes and RLS
 * enforce the same tiers independently.
 */
function PlanRoute({ feature, children }: { feature: FeatureKey; children: React.ReactNode }) {
  return <FeatureGate feature={feature}>{children}</FeatureGate>;
}

function AuthRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading, isRecovery } = useAuth();
  if (loading) return <LoadingScreen />;
  if (isRecovery) return <Navigate to="/auth/update-password" replace />;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function RedirectKeepSearch({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}`} replace />;
}

function LegacyInviteRedirect() {
  const { token } = useParams<{ token: string }>();
  return <Navigate to={token ? `/invite/${encodeURIComponent(token)}` : "/invite"} replace />;
}

const App = () => (
  <ErrorBoundary>
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <PwaInstallPrompt />
      <AuthProvider>
      <SubscriptionProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/" element={<Index />} />
          {/* Public legal pages — no authentication required */}
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
          <Route path="/refund-policy" element={<RefundPolicyPage />} />
          <Route path="/auth/login" element={<AuthRoute><LoginPage /></AuthRoute>} />
          <Route path="/register" element={<AuthRoute><RegisterPage /></AuthRoute>} />
          {/* Legacy auth register URLs keep working and preserve query params (e.g. ?ref=) */}
          <Route path="/auth/register" element={<RedirectKeepSearch to="/register" />} />
          <Route path="/auth/reset-password" element={<AuthRoute><ResetPasswordPage /></AuthRoute>} />
          <Route path="/auth/update-password" element={<UpdatePasswordPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          {/* Public invite links — no authentication required to view */}
          <Route path="/invite" element={<ChatInvitePage />} />
          <Route path="/invite/:token" element={<ChatInvitePage />} />
          {/* Legacy invite URLs keep working; the token stays the same */}
          <Route path="/chat/invite" element={<Navigate to="/invite" replace />} />
          <Route path="/chat/invite/:token" element={<LegacyInviteRedirect />} />
          <Route
            element={
              <ProtectedRoute>
                <MainLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/wallet" element={<WalletPage />} />
            <Route path="/admin/affiliates" element={<AdminAffiliatesPage />} />
            <Route path="/wallet/transactions" element={<WalletTransactionHistoryPage />} />
            <Route path="/ai-assistant" element={<AIAssistant />} />
            <Route path="/content-generator" element={<ContentGenerator />} />
            <Route path="/seo-audit" element={<PlanRoute feature="seo_audits"><SEOAudit /></PlanRoute>} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/website-builder" element={<WebsiteBuilder />} />
            <Route path="/referrals" element={<PlanRoute feature="referrals"><ReferralsPage /></PlanRoute>} />
            <Route path="/email-marketing" element={<PlanRoute feature="email_marketing"><EmailMarketing /></PlanRoute>} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/brand-spotlight" element={<BrandSpotlightPage />} />
            {/* Legacy combined page — redirect so old links/bookmarks keep working */}
            <Route path="/auth/profile" element={<Navigate to="/profile" replace />} />
          </Route>
          {/* Chat Room — full-screen WhatsApp-like layout (not inside MainLayout sidebar) */}
          <Route
            path="/chat"
            element={
              <ProtectedRoute>
                <PlanRoute feature="community_chat">
                  <ChatRoom />
                </PlanRoute>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
      </SubscriptionProvider>
      </AuthProvider>
    </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
  </ErrorBoundary>
);

export default App;