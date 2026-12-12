"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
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
      "Complete the OAuth consent flow so Ahbee Studio can read your GA4 property.",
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
      "Complete the OAuth consent flow granting the webmasters.readonly scope.",
      "Once connected, Ahbee Studio can fetch clicks, impressions, CTR and average position per query/page.",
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
      "Ahbee Studio will then be able to send campaigns you explicitly approve.",
      "Until a provider is configured, campaigns stay as drafts in Email Marketing.",
    ],
  },
];

export default function IntegrationsPage() {
  const { user } = useAuth();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadIntegrations();
  }, [user]);

  const loadIntegrations = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("integrations")
      .select("*")
      .eq("user_id", user.id);
    if (loadError) {
      setError(`Could not load integrations: ${loadError.message}`);
    }
    setIntegrations(data || []);
    setLoading(false);
  };

  const requestConnection = async (id: string) => {
    if (!user) return;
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
    return (
      <Badge variant="outline" className="text-amber-600 border-amber-500/40">
        <Clock className="w-3 h-3 mr-1" /> Pending setup
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Integrations</h1>
        <p className="text-muted-foreground">
          Connect Ahbee Studio to your marketing tools and platforms
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {integrationOptions.map((option) => {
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
            Email delivery requires a properly configured email provider and your explicit
            approval before anything is sent.
          </li>
          <li>
            API keys and secrets must always be stored server-side — never paste them into this
            app's browser settings.
          </li>
        </ul>
      </div>
    </div>
  );
}
