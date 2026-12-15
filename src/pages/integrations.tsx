"use client";

import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  getGscStatus,
  getGscProperties,
  selectGscProperty,
  disconnectGsc,
  startGscConnect,
  type GscProperty,
  type GscStatus,
} from "@/lib/gsc";
import {
  getAllIntegrationStatuses,
  disconnectIntegration,
  startGaConnect,
  getGaProperties,
  selectGaProperty,
  getGaData,
  startMetaConnect,
  getMetaData,
  connectEmailProvider,
  type IntegrationStatus,
  type GaProperty,
  type GaData,
  type MetaData,
} from "@/lib/integrations";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Mail,
  Globe,
  Search,
  Share2,
  Camera,
  CheckCircle,
  Clock,
  Loader2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  KeyRound,
} from "lucide-react";

const GA_ID = "google_analytics";
const GSC_ID = "google_search_console";
const META_ID = "meta_facebook";
const INSTAGRAM_ID = "instagram";
const EMAIL_ID = "email_provider";

const PROVIDER_LABELS: Record<string, string> = {
  [GA_ID]: "Google Analytics",
  [GSC_ID]: "Google Search Console",
  [META_ID]: "Meta & Facebook",
  [INSTAGRAM_ID]: "Instagram",
  [EMAIL_ID]: "Email (Resend)",
};

function StatusBadge({ row }: { row: IntegrationStatus | null | undefined }) {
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
      <Clock className="w-3 h-3 mr-1" /> Connecting…
    </Badge>
  );
}

function ConnectedSince({ row }: { row: IntegrationStatus | null | undefined }) {
  if (!row?.connected_at) return null;
  return (
    <span className="text-xs text-muted-foreground">
      since {new Date(row.connected_at).toLocaleDateString()}
    </span>
  );
}

function ErrorNote({ row }: { row: IntegrationStatus | null | undefined }) {
  if (!row?.last_error) return null;
  return (
    <p className="text-xs text-destructive flex items-start gap-1.5">
      <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      {row.last_error}
    </p>
  );
}

export default function IntegrationsPage() {
  const { user } = useAuth();
  const { plan, loading: planLoading, hasFeature } = useSubscription();
  const canUseVisibility = hasFeature("website_visibility");
  const [searchParams, setSearchParams] = useSearchParams();

  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // GSC state
  const [gscStatus, setGscStatus] = useState<GscStatus>(null);
  const [gscProperties, setGscProperties] = useState<GscProperty[]>([]);
  const [gscLoadingProps, setGscLoadingProps] = useState(false);

  // GA state
  const [gaProperties, setGaProperties] = useState<GaProperty[]>([]);
  const [gaLoadingProps, setGaLoadingProps] = useState(false);
  const [gaData, setGaData] = useState<GaData | null>(null);
  const [gaLoadingData, setGaLoadingData] = useState(false);

  // Meta state
  const [metaData, setMetaData] = useState<MetaData | null>(null);
  const [metaLoadingData, setMetaLoadingData] = useState(false);

  // Email (Resend) state
  const [resendKey, setResendKey] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [fromName, setFromName] = useState("");

  const loadIntegrations = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const rows = await getAllIntegrationStatuses();
      setIntegrations(rows);
    } catch (err: any) {
      setError(err?.message || "Could not load your integrations.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadGscStatus = useCallback(async () => {
    if (!canUseVisibility) return null;
    try {
      const status = await getGscStatus();
      setGscStatus(status);
      return status;
    } catch {
      return null;
    }
  }, [canUseVisibility]);

  useEffect(() => {
    if (!user || planLoading) return;
    loadIntegrations();
    loadGscStatus();
  }, [user, planLoading, loadIntegrations, loadGscStatus]);

  // Handle OAuth redirect results from all providers.
  useEffect(() => {
    const params = new URLSearchParams(searchParams);
    let changed = false;
    const take = (key: string) => {
      const v = params.get(key);
      if (v !== null) {
        params.delete(key);
        changed = true;
      }
      return v;
    };

    if (take("gsc_connected") !== null) {
      setNotice("Google Search Console connected. Now select a property below.");
    }
    if (take("ga_connected") !== null) {
      setNotice("Google Analytics connected. Now select a GA4 property below.");
    }
    if (take("meta_connected") !== null) {
      setNotice("Meta connected — your Facebook Page and linked Instagram account are now linked.");
    }
    const gscError = take("gsc_error");
    const gaError = take("ga_error");
    const metaError = take("meta_error");
    const firstError = gscError || gaError || metaError;
    if (firstError) setError(firstError);

    if (changed) {
      setSearchParams(params, { replace: true });
      loadIntegrations();
      loadGscStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const rowFor = (provider: string) => integrations.find((i) => i.provider === provider) || null;

  const handleDisconnect = async (provider: string, label: string) => {
    if (!window.confirm(`Disconnect ${label}? Ahbee AI will lose access to that account.`)) return;
    setBusyId(provider);
    setError(null);
    try {
      await disconnectIntegration(provider as any);
      if (provider === GSC_ID) {
        setGscStatus(null);
        setGscProperties([]);
      }
      if (provider === GA_ID) {
        setGaProperties([]);
        setGaData(null);
      }
      if (provider === META_ID || provider === INSTAGRAM_ID) {
        setMetaData(null);
      }
      await loadIntegrations();
      if (provider === GSC_ID) await loadGscStatus();
    } catch (err: any) {
      setError(err?.message || `Could not disconnect ${label}.`);
    } finally {
      setBusyId(null);
    }
  };

  const startOAuth = async (provider: string, starter: () => Promise<string>) => {
    setBusyId(provider);
    setError(null);
    try {
      const url = await starter();
      window.location.href = url;
    } catch (err: any) {
      setError(err?.message || "Could not start sign-in. Please try again.");
      setBusyId(null);
    }
  };

  // --- GSC handlers ---------------------------------------------------------
  const loadGscProperties = async () => {
    if (!canUseVisibility) return;
    setGscLoadingProps(true);
    setError(null);
    try {
      const props = await getGscProperties();
      setGscProperties(props);
      if (props.length === 0) {
        setNotice(
          "No verified Search Console properties were found for this Google account. Verify a property in Google Search Console first, then try again."
        );
      }
    } catch (err: any) {
      setError(err?.message || "Could not load your Search Console properties.");
    } finally {
      setGscLoadingProps(false);
    }
  };

  const handleSelectGscProperty = async (propertyId: string) => {
    if (!canUseVisibility) return;
    setBusyId(GSC_ID);
    setError(null);
    try {
      await selectGscProperty(propertyId);
      setNotice(`Property "${propertyId}" selected. Search data will now appear on your Dashboard.`);
      await loadGscStatus();
      await loadIntegrations();
    } catch (err: any) {
      setError(err?.message || "Could not save the selected property.");
    } finally {
      setBusyId(null);
    }
  };

  // --- GA handlers ----------------------------------------------------------
  const loadGaProperties = async () => {
    setGaLoadingProps(true);
    setError(null);
    try {
      const props = await getGaProperties();
      setGaProperties(props);
      if (props.length === 0) {
        setNotice(
          "No GA4 properties were found for this Google account. Create one in Google Analytics first, then try again."
        );
      }
    } catch (err: any) {
      setError(err?.message || "Could not load your GA4 properties.");
    } finally {
      setGaLoadingProps(false);
    }
  };

  const handleSelectGaProperty = async (prop: GaProperty) => {
    setBusyId(GA_ID);
    setError(null);
    try {
      await selectGaProperty(prop.id, prop.name);
      setNotice(`GA4 property "${prop.name}" selected.`);
      await loadIntegrations();
    } catch (err: any) {
      setError(err?.message || "Could not save the selected property.");
    } finally {
      setBusyId(null);
    }
  };

  const loadGaReport = async () => {
    setGaLoadingData(true);
    setError(null);
    try {
      const data = await getGaData();
      setGaData(data);
    } catch (err: any) {
      setError(err?.message || "Could not load Google Analytics data.");
    } finally {
      setGaLoadingData(false);
    }
  };

  // --- Meta handlers --------------------------------------------------------
  const loadMetaReport = async () => {
    setMetaLoadingData(true);
    setError(null);
    try {
      const data = await getMetaData();
      setMetaData(data);
    } catch (err: any) {
      setError(err?.message || "Could not load Meta data.");
    } finally {
      setMetaLoadingData(false);
    }
  };

  // --- Email handlers -------------------------------------------------------
  const handleConnectEmail = async () => {
    setBusyId(EMAIL_ID);
    setError(null);
    try {
      await connectEmailProvider({
        apiKey: resendKey.trim(),
        fromEmail: fromEmail.trim() || undefined,
        fromName: fromName.trim() || undefined,
      });
      setResendKey("");
      setNotice("Email provider connected. Campaigns you approve will be sent via your Resend account.");
      await loadIntegrations();
    } catch (err: any) {
      setError(err?.message || "Could not connect the email provider.");
    } finally {
      setBusyId(null);
    }
  };

  const gaRow = rowFor(GA_ID);
  const gscRow = rowFor(GSC_ID) || (gscStatus as any);
  const metaRow = rowFor(META_ID);
  const instagramRow = rowFor(INSTAGRAM_ID);
  const emailRow = rowFor(EMAIL_ID);

  const fmtNum = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Integrations</h1>
        <p className="text-muted-foreground">
          Link your accounts here — one click signs you in with the provider and connects it. No
          setup steps or connection requests.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-destructive">{error}</p>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-3 rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm">
          <CheckCircle className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
          <p>{notice}</p>
        </div>
      )}

      {loading || planLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* ---------------- Google Analytics ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">Google Analytics</CardTitle>
                  <CardDescription className="text-xs">Analytics</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Link your Google account to pull GA4 traffic, users and conversions into Ahbee AI.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={gaRow} />
                <ConnectedSince row={gaRow} />
              </div>
              {gaRow?.google_email && (
                <p className="text-xs text-muted-foreground">
                  Google account: <span className="font-medium text-foreground">{gaRow.google_email}</span>
                </p>
              )}
              {gaRow?.status === "connected" && gaRow.property_name && (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                  <span>
                    Property: <span className="font-medium text-foreground">{gaRow.property_name}</span>
                  </span>
                </p>
              )}
              {gaRow?.status === "connected" && !gaRow.property_id && (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                  Connected — now choose which GA4 property to sync.
                </p>
              )}
              <ErrorNote row={gaRow} />

              {gaRow?.status === "connected" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {gaRow.property_id ? "Change property" : "Select a property"}
                    </p>
                    <Button variant="ghost" size="sm" onClick={loadGaProperties} disabled={gaLoadingProps || busyId === GA_ID}>
                      {gaLoadingProps ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
                      Refresh
                    </Button>
                  </div>
                  {gaLoadingProps ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading your GA4 properties…
                    </div>
                  ) : gaProperties.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Click Refresh to load the GA4 properties under your Google account.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {gaProperties.map((prop) => (
                        <button
                          key={prop.id}
                          onClick={() => handleSelectGaProperty(prop)}
                          disabled={busyId === GA_ID}
                          className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                            gaRow.property_id === prop.id
                              ? "border-orange-500/60 bg-orange-500/5"
                              : "border-border hover:bg-accent"
                          }`}
                        >
                          <span className="truncate">
                            {prop.name}
                            {prop.account ? <span className="text-muted-foreground"> · {prop.account}</span> : null}
                          </span>
                          <Badge variant="secondary" className="shrink-0 text-[10px]">GA4</Badge>
                        </button>
                      ))}
                    </div>
                  )}

                  {gaRow.property_id && (
                    <div className="space-y-2 pt-1">
                      <Button variant="outline" size="sm" onClick={loadGaReport} disabled={gaLoadingData} className="w-full">
                        {gaLoadingData ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-2" />}
                        Load last 28 days
                      </Button>
                      {gaData && (
                        <div className="grid grid-cols-2 gap-2 text-center">
                          <div className="rounded-lg border border-border p-2">
                            <p className="text-lg font-bold">{fmtNum(gaData.totals.sessions)}</p>
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Sessions</p>
                          </div>
                          <div className="rounded-lg border border-border p-2">
                            <p className="text-lg font-bold">{fmtNum(gaData.totals.users)}</p>
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Users</p>
                          </div>
                          <div className="rounded-lg border border-border p-2">
                            <p className="text-lg font-bold">{fmtNum(gaData.totals.pageViews)}</p>
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Page views</p>
                          </div>
                          <div className="rounded-lg border border-border p-2">
                            <p className="text-lg font-bold">{fmtNum(gaData.totals.conversions)}</p>
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Conversions</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
            <CardFooter>
              {gaRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(GA_ID, PROVIDER_LABELS[GA_ID])} disabled={busyId === GA_ID} className="w-full">
                  {busyId === GA_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={() => startOAuth(GA_ID, startGaConnect)} disabled={busyId === GA_ID} className="w-full">
                  {busyId === GA_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  {gaRow?.status === "error" ? "Reconnect Google Account" : "Connect Google Account"}
                </Button>
              )}
            </CardFooter>
          </Card>

          {/* ---------------- Google Search Console ---------------- */}
          {!canUseVisibility ? (
            <Card className="flex flex-col border-orange-500/30">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <Search className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="text-base">Google Search Console</CardTitle>
                    <CardDescription className="text-xs">SEO · {PLAN_LABELS.business_pro}</CardDescription>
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
          ) : (
            <Card className="flex flex-col border-orange-500/30">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <Search className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="text-base">Google Search Console</CardTitle>
                    <CardDescription className="text-xs">SEO</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-1 space-y-3">
                <p className="text-sm text-muted-foreground">
                  Link your Google account to see real clicks, impressions, CTR and rankings.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge row={gscRow} />
                  <ConnectedSince row={gscRow} />
                </div>
                {gscRow?.google_email && (
                  <p className="text-xs text-muted-foreground">
                    Google account: <span className="font-medium text-foreground">{gscRow.google_email}</span>
                  </p>
                )}
                {gscRow?.status === "connected" && gscRow.property_name && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                    <span>
                      Property: <span className="font-medium text-foreground">{gscRow.property_name}</span>
                    </span>
                  </p>
                )}
                {gscRow?.status === "connected" && !gscRow.property_id && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                    Connected — now choose which verified property to sync.
                  </p>
                )}
                {gscRow?.status === "pending" && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                    Waiting for Google sign-in to complete. If you closed the Google window, click
                    Connect again.
                  </p>
                )}
                <ErrorNote row={gscRow} />

                {gscRow?.status === "connected" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {gscRow.property_id ? "Change property" : "Select a property"}
                      </p>
                      <Button variant="ghost" size="sm" onClick={loadGscProperties} disabled={gscLoadingProps || busyId === GSC_ID}>
                        {gscLoadingProps ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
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
                            onClick={() => handleSelectGscProperty(prop.siteUrl)}
                            disabled={busyId === GSC_ID}
                            className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                              gscRow.property_id === prop.siteUrl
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
              </CardContent>
              <CardFooter>
                {gscRow?.status === "connected" ? (
                  <Button variant="destructive" onClick={() => handleDisconnect(GSC_ID, PROVIDER_LABELS[GSC_ID])} disabled={busyId === GSC_ID} className="w-full">
                    {busyId === GSC_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    onClick={() => startOAuth(GSC_ID, startGscConnect)}
                    disabled={busyId === GSC_ID}
                    className="w-full"
                  >
                    {busyId === GSC_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    {gscRow?.status === "error"
                      ? "Reconnect Google Account"
                      : gscRow?.status === "pending"
                        ? "Continue with Google"
                        : "Connect Google Account"}
                  </Button>
                )}
              </CardFooter>
            </Card>
          )}

          {/* ---------------- Meta & Facebook ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">Meta &amp; Facebook</CardTitle>
                  <CardDescription className="text-xs">Advertising</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Sign in with Facebook to link your Facebook Page. If your Instagram business
                account is linked to that Page, it connects automatically too.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={metaRow} />
                <ConnectedSince row={metaRow} />
              </div>
              {metaRow?.account_name && (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                  <span>
                    Page: <span className="font-medium text-foreground">{metaRow.account_name}</span>
                  </span>
                </p>
              )}
              <ErrorNote row={metaRow} />

              {metaRow?.status === "connected" && (
                <div className="space-y-2">
                  <Button variant="outline" size="sm" onClick={loadMetaReport} disabled={metaLoadingData} className="w-full">
                    {metaLoadingData ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-2" />}
                    Load Page insights
                  </Button>
                  {metaData?.facebook && (
                    <p className="text-xs text-muted-foreground">
                      {metaData.facebook.insights.length > 0
                        ? `${metaData.facebook.insights.length} insight series loaded for ${metaData.facebook.account_name || "your Page"}.`
                        : `No insight series returned yet for ${metaData.facebook.account_name || "your Page"}.`}
                    </p>
                  )}
                </div>
              )}
            </CardContent>
            <CardFooter>
              {metaRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(META_ID, PROVIDER_LABELS[META_ID])} disabled={busyId === META_ID} className="w-full">
                  {busyId === META_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={() => startOAuth(META_ID, startMetaConnect)} disabled={busyId === META_ID} className="w-full">
                  {busyId === META_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  {metaRow?.status === "error" ? "Reconnect Facebook" : "Connect with Facebook"}
                </Button>
              )}
            </CardFooter>
          </Card>

          {/* ---------------- Instagram ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">Instagram</CardTitle>
                  <CardDescription className="text-xs">Social Media</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Instagram links automatically when you connect Meta above, as long as your
                Instagram business account is linked to your Facebook Page.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={instagramRow} />
                <ConnectedSince row={instagramRow} />
              </div>
              {instagramRow?.account_name && (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                  <span>
                    Account: <span className="font-medium text-foreground">{instagramRow.account_name}</span>
                  </span>
                </p>
              )}
              {metaData?.instagram && (
                <p className="text-xs text-muted-foreground">
                  {metaData.instagram.followers_count != null
                    ? `${fmtNum(metaData.instagram.followers_count)} followers`
                    : "Profile loaded"}
                  {metaData.instagram.media_count != null ? ` · ${fmtNum(metaData.instagram.media_count)} posts` : ""}
                </p>
              )}
              <ErrorNote row={instagramRow} />
            </CardContent>
            <CardFooter>
              {instagramRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(INSTAGRAM_ID, PROVIDER_LABELS[INSTAGRAM_ID])} disabled={busyId === INSTAGRAM_ID} className="w-full">
                  {busyId === INSTAGRAM_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={() => startOAuth(META_ID, startMetaConnect)} disabled={busyId === META_ID} className="w-full">
                  {busyId === META_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Connect via Meta
                </Button>
              )}
            </CardFooter>
          </Card>

          {/* ---------------- Email (Resend) ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">Email Marketing (Resend)</CardTitle>
                  <CardDescription className="text-xs">Email</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Paste your free Resend API key to link your email account. We verify it with
                Resend and store it encrypted — it never appears in your browser again.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={emailRow} />
                <ConnectedSince row={emailRow} />
              </div>
              {emailRow?.status === "connected" && (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                  <span>
                    Sending as{" "}
                    <span className="font-medium text-foreground">
                      {emailRow.account_name && emailRow.account_name !== "Resend"
                        ? `${emailRow.account_name}${emailRow.account_id ? ` <${emailRow.account_id}>` : ""}`
                        : emailRow.account_id || "your Resend account"}
                    </span>
                  </span>
                </p>
              )}
              <ErrorNote row={emailRow} />

              {emailRow?.status !== "connected" && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor="resend-key" className="text-xs">Resend API key</Label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="resend-key"
                        type="password"
                        placeholder="re_…"
                        value={resendKey}
                        onChange={(e) => setResendKey(e.target.value)}
                        className="pl-9"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="from-name" className="text-xs">From name (optional)</Label>
                      <Input
                        id="from-name"
                        placeholder="Ahbee AI"
                        value={fromName}
                        onChange={(e) => setFromName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="from-email" className="text-xs">From email (optional)</Label>
                      <Input
                        id="from-email"
                        type="email"
                        placeholder="you@yourdomain.com"
                        value={fromEmail}
                        onChange={(e) => setFromEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Get a free key at resend.com (3,000 emails/month free). Use a verified domain
                    for production sending.
                  </p>
                </div>
              )}
            </CardContent>
            <CardFooter>
              {emailRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(EMAIL_ID, PROVIDER_LABELS[EMAIL_ID])} disabled={busyId === EMAIL_ID} className="w-full">
                  {busyId === EMAIL_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={handleConnectEmail} disabled={busyId === EMAIL_ID || !resendKey.trim()} className="w-full">
                  {busyId === EMAIL_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Connect Email Provider
                </Button>
              )}
            </CardFooter>
          </Card>
        </div>
      )}

      <div className="bg-muted rounded-lg p-4">
        <h3 className="font-semibold mb-2">Important Notes</h3>
        <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
          <li>
            Connecting signs you in with the provider and links the account here — there are no
            setup steps or connection requests to wait on.
          </li>
          <li>
            Google services use read-only access. OAuth tokens are stored securely on the server
            and are never exposed to the browser.
          </li>
          <li>
            One Meta sign-in links both your Facebook Page and, when linked to that Page, your
            Instagram business account.
          </li>
          <li>
            Your Resend API key is verified with Resend, encrypted on the server, and only used to
            send campaigns you explicitly approve.
          </li>
        </ul>
      </div>
    </div>
  );
}
