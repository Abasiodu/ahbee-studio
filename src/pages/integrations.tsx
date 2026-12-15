"use client";

import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import {
  getGscStatus,
  getGscProperties,
  selectGscProperty,
  disconnectGsc,
  startGscConnect,
  type GscProperty,
  type GscStatus,
} from "@/lib/gsc";
import { useSubscription } from "@/hooks/useSubscription";
import { PLAN_LABELS, PLAN_PRICES } from "@/lib/plans";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Mail,
  Globe,
  Search,
  Share2,
  CheckCircle,
  Clock,
  Loader2,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  XCircle,
  RefreshCw,
} from "lucide-react";

type IntegrationOption = {
  id: string;
  name: string;
  description: string;
  icon: any;
  category: string;
  setupSteps: string[];
  docsUrl?: string;
  docsLabel?: string;
};

const integrationOptions: IntegrationOption[] = [
  {
    id: "google_analytics",
    name: "Google Analytics",
    description: "Track website traffic and user behavior",
    icon: Globe,
    category: "Analytics",
    setupSteps: [
      "Create a Google Cloud project and enable the Google Analytics Data API.",
      "Create OAuth 2.0 credentials (Web application) and add this app's callback URL.",
      "Store the client ID/secret as server-side environment variables (never in the browser).",
      "Complete the OAuth consent flow so Ahbee AI can read your GA4 property.",
      "Once connected, traffic figures can be pulled into Marketing Reports automatically.",
    ],
    docsUrl: "https://developers.google.com/analytics/devguides/reporting/data/v1",
    docsLabel: "GA4 Data API documentation",
  },
  {
    id: "google_search_console",
    name: "Google Search Console",
    description: "Monitor search performance and indexing",
    icon: Search,
    category: "SEO",
    setupSteps: [
      "Verify ownership of your property in Google Search Console (search.google.com/search-console).",
      "In Google Cloud Console, enable the Google Search Console API for your project.",
      "Create OAuth 2.0 credentials and add this app's callback URL as an authorized redirect URI.",
      "Store the client ID/secret as server-side environment variables (never in the browser).",
      "Click Connect below and grant read-only access (webmasters.readonly).",
      "Select your verified property — Ahbee AI can then fetch clicks, impressions, CTR and average position per query/page.",
    ],
    docsUrl: "https://developers.google.com/webmaster-tools/v1/searchanalytics/query",
    docsLabel: "Search Console API documentation",
  },
  {
    id: "meta_facebook",
    name: "Meta & Facebook",
    description: "Manage Facebook and Instagram ad campaigns",
    icon: Share2,
    category: "Advertising",
    setupSteps: [
      "Create a Meta app in the Meta for Developers portal and add the Marketing API product.",
      "Configure OAuth redirect URIs for this app and request ads_read permissions.",
      "Store the app ID/secret as server-side environment variables.",
      "Complete the OAuth flow with a user who manages the ad account.",
      "Once connected, campaign performance can be pulled into Marketing Reports.",
    ],
    docsUrl: "https://developers.facebook.com/docs/marketing-api/",
    docsLabel: "Meta Marketing API documentation",
  },
  {
    id: "instagram",
    name: "Instagram",
    description: "Connect Instagram business account",
    icon: Share2,
    category: "Social Media",
    setupSteps: [
      "Convert the Instagram account to a Business or Creator account linked to a Facebook Page.",
      "Create a Meta app with the Instagram Graph API product enabled.",
      "Store the app ID/secret as server-side environment variables.",
      "Complete the OAuth flow granting instagram_basic and instagram_manage_insights.",
      "Once connected, profile insights can be pulled into Marketing Reports.",
    ],
    docsUrl: "https://developers.facebook.com/docs/instagram-api/",
    docsLabel: "Instagram Graph API documentation",
  },
  {
    id: "email_provider",
    name: "Email Marketing Provider",
    description: "Connect your email service for campaign delivery",
    icon: Mail,
    category: "Email",
    setupSteps: [
      "Choose a provider (e.g. Resend, SendGrid, Amazon SES) and create an API key.",
      "Verify your sending domain (SPF/DKIM records) with the provider.",
      "Store the API key as a server-side environment variable (never in the browser).",
      "Ahbee AI will then be able to send campaigns you explicitly approve.",
      "Until a provider is configured, campaigns stay as drafts in Email Marketing.",
    ],
  },
];

const GSC_ID = "google_search_console";

export default function IntegrationsPage() {
  const { user } = useAuth();
  const { plan, loading: planLoading, hasFeature } = useSubscription();
  const canUseVisibility = hasFeature("website_visibility");
  const [searchParams, setSearchParams] = useSearchParams();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // GSC-specific state
  const [gscStatus, setGscStatus] = useState<GscStatus>(null);
  const [gscProperties, setGscProperties] = useState<GscProperty[]>([]);
  const [gscLoadingProps, setGscLoadingProps] = useState(false);
  const [gscNotice, setGscNotice] = useState<string | null>(null);

  const loadIntegrations = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("integrations")
      .select("id, provider, status, connected_at, property_id, property_name, google_email, last_error, updated_at")
      .eq("user_id", user.id);
    if (loadError) {
      setError(`Could not load integrations: ${loadError.message}`);
    }
    setIntegrations(data || []);
    setLoading(false);
  }, [user]);

  const loadGscStatus = useCallback(async () => {
    // Search Console visibility is Business Pro only — skip probing below that tier.
    if (!canUseVisibility) return null;
    try {
      const status = await getGscStatus();
      setGscStatus(status);
      return status;
    } catch {
      // Status endpoint may fail before server env is configured; fall back to DB row.
      return null;
    }
  }, [canUseVisibility]);

  useEffect(() => {
    if (!user || planLoading) return;
    loadIntegrations();
    loadGscStatus();
  }, [user, planLoading, loadIntegrations, loadGscStatus]);

  // Handle OAuth redirect results
  useEffect(() => {
    const connected = searchParams.get("gsc_connected");
    const gscError = searchParams.get("gsc_error");
    if (connected) {
      setGscNotice("Google Search Console connected. Now select a property below.");
      loadIntegrations();
      loadGscStatus();
      const next = new URLSearchParams(searchParams);
      next.delete("gsc_connected");
      setSearchParams(next, { replace: true });
    } else if (gscError) {
      setError(gscError);
      const next = new URLSearchParams(searchParams);
      next.delete("gsc_error");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, loadIntegrations, loadGscStatus, setSearchParams]);

  const loadProperties = async () => {
    if (!canUseVisibility) return;
    setGscLoadingProps(true);
    setError(null);
    try {
      const props = await getGscProperties();
      setGscProperties(props);
      if (props.length === 0) {
        setGscNotice(
          "No verified Search Console properties were found for this Google account. Verify a property in Google Search Console first, then try again."
        );
      }
    } catch (err: any) {
      setError(err?.message || "Could not load your Search Console properties.");
    } finally {
      setGscLoadingProps(false);
    }
  };

  const handleSelectProperty = async (propertyId: string) => {
    if (!canUseVisibility) return;
    setBusyId(GSC_ID);
    setError(null);
    try {
      await selectGscProperty(propertyId);
      setGscNotice(`Property "${propertyId}" selected. Search data will now appear on your Dashboard.`);
      await loadGscStatus();
      await loadIntegrations();
    } catch (err: any) {
      setError(err?.message || "Could not save the selected property.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnectGsc = async () => {
    if (!window.confirm("Disconnect Google Search Console? Ahbee AI will lose access to your search data.")) return;
    setBusyId(GSC_ID);
    setError(null);
    try {
      await disconnectGsc();
      setGscStatus(null);
      setGscProperties([]);
      setGscNotice(null);
      await loadIntegrations();
    } catch (err: any) {
      setError(err?.message || "Could not disconnect Google Search Console.");
    } finally {
      setBusyId(null);
    }
  };

  const requestConnection = async (id: string) => {
    if (!user) return;
    // Search Console visibility connections are Business Pro only.
    if (id === GSC_ID && !canUseVisibility) return;
    setBusyId(id);
    setError(null);
    const { error: insertError } = await supabase.from("integrations").insert({
      user_id: user.id,
      provider: id,
      status: "pending",
      connected_at: null,
      config: null,
    });
    setBusyId(null);
    if (insertError) {
      setError(`Could not save the connection request: ${insertError.message}`);
      return;
    }
    loadIntegrations();
  };

  const disconnectIntegration = async (id: string) => {
    if (!user) return;
    setBusyId(id);
    await supabase.from("integrations").delete().eq("provider", id).eq("user_id", user.id);
    setBusyId(null);
    loadIntegrations();
  };

  const statusBadge = (row: any) => {
    if (!row) return <Badge variant="secondary">Not connected</Badge>;
    if (row.status === "connected") return <Badge>Connected</Badge>;
    if (row.status === "error")
      return (
        <Badge variant="destructive">
          <XCircle className="w-3 h-3 mr-1" /> Connection error
        </Badge>
      );
    return (
      <Badge variant="outline" className="text-amber-600 border-amber-500/40">
        <Clock className="w-3 h-3 mr-1" /> Pending setup
      </Badge>
    );
  };

  const renderGscCard = (option: IntegrationOption) => {
    // Website visibility analysis (Search Console) is Business Pro only.
    // Growth keeps marketing integrations, but the visibility connection
    // itself requires Business Pro.
    if (!canUseVisibility) {
      return (
        <Card key={option.id} className="flex flex-col border-orange-500/30">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                <option.icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-base">{option.name}</CardTitle>
                <CardDescription className="text-xs">
                  {option.category} · {PLAN_LABELS.business_pro}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex-1 space-y-3">
            <p className="text-sm text-muted-foreground">
              Website visibility analysis with Google Search Console is a Business Pro feature
              ({PLAN_PRICES.business_pro}/month). You are on the {PLAN_LABELS[plan]} plan.
            </p>
          </CardContent>
          <CardFooter>
            <Button asChild className="w-full">
              <Link to="/pricing">Upgrade to Business Pro</Link>
            </Button>
          </CardFooter>
        </Card>
      );
    }

    const row = integrations.find((i) => i.provider === GSC_ID) || gscStatus;
    const isConnected = row?.status === "connected";
    const isError = row?.status === "error";
    const isPending = !!row && row.status === "pending";
    const expanded = expandedId === GSC_ID;
    const needsProperty = isConnected && !row?.property_id;

    return (
      <Card key={option.id} className="flex flex-col border-orange-500/30">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
              <option.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-base">{option.name}</CardTitle>
              <CardDescription className="text-xs">{option.category}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex-1 space-y-3">
          <p className="text-sm text-muted-foreground">{option.description}</p>

          <div className="flex flex-wrap items-center gap-2">
            {statusBadge(row)}
            {isConnected && row.connected_at && (
              <span className="text-xs text-muted-foreground">
                since {new Date(row.connected_at).toLocaleDateString()}
              </span>
            )}
          </div>

          {row?.google_email && (
            <p className="text-xs text-muted-foreground">
              Google account: <span className="font-medium text-foreground">{row.google_email}</span>
            </p>
          )}

          {isConnected && row.property_name && (
            <p className="text-xs text-muted-foreground flex items-start gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
              <span>
                Property: <span className="font-medium text-foreground">{row.property_name}</span>
              </span>
            </p>
          )}

          {needsProperty && (
            <p className="text-xs text-muted-foreground flex items-start gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
              Connected — now choose which verified property to sync.
            </p>
          )}

          {isPending && (
            <p className="text-xs text-muted-foreground flex items-start gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
              Waiting for Google sign-in to complete. If you closed the Google window, click
              Connect again.
            </p>
          )}

          {isError && row.last_error && (
            <p className="text-xs text-destructive flex items-start gap-1.5">
              <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {row.last_error}
            </p>
          )}

          {gscNotice && (
            <p className="text-xs text-muted-foreground rounded-lg border border-border bg-muted/40 p-2.5">
              {gscNotice}
            </p>
          )}

          {isConnected && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {row.property_id ? "Change property" : "Select a property"}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={loadProperties}
                  disabled={gscLoadingProps || busyId === GSC_ID}
                >
                  {gscLoadingProps ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 mr-1" />
                  )}
                  Refresh
                </Button>
              </div>
              {gscLoadingProps ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading your verified properties…
                </div>
              ) : gscProperties.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Click Refresh to load the properties verified under your Google account.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {gscProperties.map((prop) => (
                    <button
                      key={prop.siteUrl}
                      onClick={() => handleSelectProperty(prop.siteUrl)}
                      disabled={busyId === GSC_ID}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                        row.property_id === prop.siteUrl
                          ? "border-orange-500/60 bg-orange-500/5"
                          : "border-border hover:bg-accent"
                      }`}
                    >
                      <span className="truncate">{prop.siteUrl}</span>
                      <Badge variant="secondary" className="shrink-0 text-[10px]">
                        {prop.permissionLevel}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {expanded && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Setup instructions
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-muted-foreground">
                {option.setupSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              {option.docsUrl && (
                <a
                  href={option.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-orange-600 hover:text-orange-500"
                >
                  {option.docsLabel} <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-col items-stretch gap-2">
          <div className="flex gap-2">
            {!row || isError ? (
              <Button
                onClick={async () => {
                  window.location.href = await startGscConnect();
                }}
                className="flex-1"
              >
                {isError ? "Reconnect Google Account" : "Connect Google Account"}
              </Button>
            ) : isPending ? (
              <Button
                onClick={async () => {
                  window.location.href = await startGscConnect();
                }}
                className="flex-1"
              >
                Continue with Google
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={handleDisconnectGsc}
                disabled={busyId === GSC_ID}
                className="flex-1"
              >
                {busyId === GSC_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Disconnect
              </Button>
            )}
            <Button variant="outline" onClick={() => setExpandedId(expanded ? null : GSC_ID)}>
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              <span className="ml-1 hidden sm:inline">{expanded ? "Hide setup" : "Setup"}</span>
            </Button>
          </div>
        </CardFooter>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Integrations</h1>
        <p className="text-muted-foreground">
          Connect Ahbee AI to your marketing tools and platforms
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      {loading || planLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {integrationOptions.map((option) => {
            if (option.id === GSC_ID) return renderGscCard(option);

            const row = integrations.find((i) => i.provider === option.id);
            const isConnected = row?.status === "connected";
            const isPending = !!row && row.status !== "connected";
            const expanded = expandedId === option.id;
            return (
              <Card key={option.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <option.icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-base">{option.name}</CardTitle>
                      <CardDescription className="text-xs">{option.category}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 space-y-3">
                  <p className="text-sm text-muted-foreground">{option.description}</p>

                  <div className="flex items-center gap-2">
                    {statusBadge(row)}
                    {isConnected && row.connected_at && (
                      <span className="text-xs text-muted-foreground">
                        since {new Date(row.connected_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>

                  {isPending && (
                    <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                      Connection requested. This integration is not active yet — follow the setup
                      steps below to finish connecting it.
                    </p>
                  )}
                  {isConnected && (
                    <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                      Connected and syncing data.
                    </p>
                  )}

                  {expanded && (
                    <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Setup instructions
                      </p>
                      <ol className="list-decimal list-inside space-y-1.5 text-xs text-muted-foreground">
                        {option.setupSteps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                      {option.docsUrl && (
                        <a
                          href={option.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-orange-600 hover:text-orange-500"
                        >
                          {option.docsLabel} <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </CardContent>
                <CardFooter className="flex flex-col items-stretch gap-2">
                  <div className="flex gap-2">
                    {!row ? (
                      <Button
                        onClick={() => requestConnection(option.id)}
                        disabled={busyId === option.id}
                        className="flex-1"
                      >
                        {busyId === option.id ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : null}
                        Request Connection
                      </Button>
                    ) : (
                      <Button
                        variant="destructive"
                        onClick={() => disconnectIntegration(option.id)}
                        disabled={busyId === option.id}
                        className="flex-1"
                      >
                        {busyId === option.id ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : null}
                        {isConnected ? "Disconnect" : "Cancel Request"}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => setExpandedId(expanded ? null : option.id)}
                    >
                      {expanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                      <span className="ml-1 hidden sm:inline">
                        {expanded ? "Hide setup" : "Setup"}
                      </span>
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <div className="bg-muted rounded-lg p-4">
        <h3 className="font-semibold mb-2">Important Notes</h3>
        <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
          <li>
            An integration only shows as "Connected" after real OAuth authentication and data
            retrieval have been implemented and completed for your account.
          </li>
          <li>
            "Pending setup" means you requested a connection — follow the setup steps on the card
            to finish it. No data is imported automatically.
          </li>
          <li>
            Google Search Console uses read-only access. OAuth tokens are stored securely on the
            server and are never exposed to the browser.
          </li>
          <li>
            Email delivery requires a properly configured email provider and your explicit
            approval before anything is sent.
          </li>
        </ul>
      </div>
    </div>
  );
}
