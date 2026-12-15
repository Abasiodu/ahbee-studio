"use client";

import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  getGscStatus,
  getGscProperties,
  selectGscProperty,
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
  startFacebookConnect,
  getFacebookData,
  startInstagramConnect,
  getInstagramData,
  startTikTokConnect,
  getTikTokData,
  startLinkedInConnect,
  getLinkedInData,
  connectEmailProvider,
  type IntegrationStatus,
  type GaProperty,
  type GaData,
  type FacebookData,
  type InstagramData,
  type TikTokData,
  type LinkedInData,
  type EmailProviderKey,
} from "@/lib/integrations";
import { ConnectDialog, type ConnectChoice } from "@/components/connect-dialog";
import { isAdminEmail } from "@/lib/admin";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Mail,
  Globe,
  Search,
  Share2,
  Camera,
  Music2,
  Briefcase,
  CheckCircle,
  Clock,
  Loader2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  Lock,
  Sparkles,
} from "lucide-react";

const GA_ID = "google_analytics";
const GSC_ID = "google_search_console";
const FACEBOOK_ID = "facebook";
const INSTAGRAM_ID = "instagram";
const TIKTOK_ID = "tiktok";
const LINKEDIN_ID = "linkedin";
const EMAIL_ID = "email_provider";

const PROVIDER_LABELS: Record<string, string> = {
  [GA_ID]: "Google Analytics",
  [GSC_ID]: "Google Search Console",
  [FACEBOOK_ID]: "Facebook",
  [INSTAGRAM_ID]: "Instagram",
  [TIKTOK_ID]: "TikTok",
  [LINKEDIN_ID]: "LinkedIn",
  [EMAIL_ID]: "Email Marketing",
};

const EMAIL_PROVIDER_OPTIONS: Array<{ value: EmailProviderKey; label: string; hint: string }> = [
  { value: "sender", label: "Sender", hint: "sender.net" },
  { value: "brevo", label: "Brevo", hint: "brevo.com" },
  { value: "mailerlite", label: "MailerLite", hint: "mailerlite.com" },
];

function emailProviderLabel(key: string | null | undefined): string {
  if (key === "brevo") return "Brevo";
  if (key === "mailerlite") return "MailerLite";
  if (key === "resend") return "Resend";
  return "Sender";
}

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

function AccountLine({ row, label }: { row: IntegrationStatus | null | undefined; label: string }) {
  if (!row?.account_name) return null;
  return (
    <p className="text-xs text-muted-foreground flex items-start gap-1.5">
      <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
      <span>
        {label}: <span className="font-medium text-foreground">{row.account_name}</span>
      </span>
    </p>
  );
}

export default function IntegrationsPage() {
  const { user, loading: authLoading } = useAuth();
  const { plan, loading: planLoading, hasFeature } = useSubscription();
  // TEMPORARY: integrations are locked for everyone except the admin
  // account while setup is finished (see src/lib/admin.ts). The server
  // enforces the same rule on /api/integrations/*.
  const isAdmin = isAdminEmail(user?.email);
  const canUseVisibility = hasFeature("website_visibility");
  const [searchParams, setSearchParams] = useSearchParams();

  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);

  // GSC state
  const [gscStatus, setGscStatus] = useState<GscStatus>(null);
  const [gscProperties, setGscProperties] = useState<GscProperty[]>([]);
  const [gscLoadingProps, setGscLoadingProps] = useState(false);

  // GA state
  const [gaProperties, setGaProperties] = useState<GaProperty[]>([]);
  const [gaLoadingProps, setGaLoadingProps] = useState(false);
  const [gaData, setGaData] = useState<GaData | null>(null);
  const [gaLoadingData, setGaLoadingData] = useState(false);

  // Social data state
  const [facebookData, setFacebookData] = useState<FacebookData | null>(null);
  const [facebookLoadingData, setFacebookLoadingData] = useState(false);
  const [instagramData, setInstagramData] = useState<InstagramData | null>(null);
  const [instagramLoadingData, setInstagramLoadingData] = useState(false);
  const [tiktokData, setTikTokData] = useState<TikTokData | null>(null);
  const [tiktokLoadingData, setTikTokLoadingData] = useState(false);
  const [linkedinData, setLinkedInData] = useState<LinkedInData | null>(null);
  const [linkedinLoadingData, setLinkedInLoadingData] = useState(false);

  // Email state
  const [emailProvider, setEmailProvider] = useState<EmailProviderKey>("sender");
  const [emailKey, setEmailKey] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [fromName, setFromName] = useState("");

  // Username-first linking: the handle the user types before connecting.
  // The server verifies the OAuth profile matches it before linking.
  const [facebookUsername, setFacebookUsername] = useState("");
  const [instagramUsername, setInstagramUsername] = useState("");
  const [tiktokUsername, setTiktokUsername] = useState("");
  const [linkedinUsername, setLinkedinUsername] = useState("");

  const loadIntegrations = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoading(true);
    try {
      const rows = await getAllIntegrationStatuses();
      setIntegrations(rows);
    } catch (err: any) {
      setError(err?.message || "Could not load your integrations.");
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin]);

  const loadGscStatus = useCallback(async () => {
    if (!canUseVisibility || !isAdmin) return null;
    try {
      const status = await getGscStatus();
      setGscStatus(status);
      return status;
    } catch {
      return null;
    }
  }, [canUseVisibility, isAdmin]);

  useEffect(() => {
    if (!user || planLoading || !isAdmin) return;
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
    if (take("facebook_connected") !== null) {
      setNotice("Facebook connected. Your Facebook Page is now linked.");
    }
    if (take("instagram_connected") !== null) {
      setNotice("Instagram connected. Your Instagram account is now linked.");
    }
    if (take("tiktok_connected") !== null) {
      setNotice("TikTok connected. Your TikTok account is now linked.");
    }
    if (take("linkedin_connected") !== null) {
      setNotice("LinkedIn connected. Your LinkedIn profile is now linked.");
    }

    const firstError =
      take("gsc_error") ||
      take("ga_error") ||
      take("facebook_error") ||
      take("instagram_error") ||
      take("tiktok_error") ||
      take("linkedin_error");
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
      if (provider === FACEBOOK_ID) setFacebookData(null);
      if (provider === INSTAGRAM_ID) setInstagramData(null);
      if (provider === TIKTOK_ID) setTikTokData(null);
      if (provider === LINKEDIN_ID) setLinkedInData(null);
      await loadIntegrations();
      if (provider === GSC_ID) await loadGscStatus();
    } catch (err: any) {
      setError(err?.message || `Could not disconnect ${label}.`);
    } finally {
      setBusyId(null);
    }
  };

  const startOAuth = async (provider: string, starter: (username?: string) => Promise<string>) => {
    setBusyId(provider);
    setError(null);
    try {
      const username =
        provider === FACEBOOK_ID
          ? facebookUsername
          : provider === INSTAGRAM_ID
            ? instagramUsername
            : provider === TIKTOK_ID
              ? tiktokUsername
              : provider === LINKEDIN_ID
                ? linkedinUsername
                : undefined;
      const url = await starter(username?.trim() || undefined);
      window.location.href = url;
    } catch (err: any) {
      setError(err?.message || "Could not start sign in. Please try again.");
      setBusyId(null);
    }
  };

  const handleConnectChoice = async (choice: ConnectChoice) => {
    setConnectOpen(false);
    if (choice === "email") {
      document.getElementById("email-provider")?.scrollIntoView({ behavior: "smooth", block: "center" });
      setNotice("For email, choose Sender, Brevo or MailerLite below, paste your API key, then tap Connect Email Provider.");
      return;
    }
    if (choice === GA_ID) return startOAuth(GA_ID, startGaConnect);
    if (choice === GSC_ID) return startOAuth(GSC_ID, startGscConnect);
    if (choice === FACEBOOK_ID) return startOAuth(FACEBOOK_ID, startFacebookConnect);
    if (choice === INSTAGRAM_ID) return startOAuth(INSTAGRAM_ID, startInstagramConnect);
    if (choice === TIKTOK_ID) return startOAuth(TIKTOK_ID, startTikTokConnect);
    if (choice === LINKEDIN_ID) return startOAuth(LINKEDIN_ID, startLinkedInConnect);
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

  // --- Social data handlers -------------------------------------------------
  const loadFacebookReport = async () => {
    setFacebookLoadingData(true);
    setError(null);
    try {
      setFacebookData(await getFacebookData());
    } catch (err: any) {
      setError(err?.message || "Could not load Facebook data.");
    } finally {
      setFacebookLoadingData(false);
    }
  };

  const loadInstagramReport = async () => {
    setInstagramLoadingData(true);
    setError(null);
    try {
      setInstagramData(await getInstagramData());
    } catch (err: any) {
      setError(err?.message || "Could not load Instagram data.");
    } finally {
      setInstagramLoadingData(false);
    }
  };

  const loadTikTokReport = async () => {
    setTikTokLoadingData(true);
    setError(null);
    try {
      setTikTokData(await getTikTokData());
    } catch (err: any) {
      setError(err?.message || "Could not load TikTok data.");
    } finally {
      setTikTokLoadingData(false);
    }
  };

  const loadLinkedInReport = async () => {
    setLinkedInLoadingData(true);
    setError(null);
    try {
      setLinkedInData(await getLinkedInData());
    } catch (err: any) {
      setError(err?.message || "Could not load LinkedIn data.");
    } finally {
      setLinkedInLoadingData(false);
    }
  };

  // --- Email handlers -------------------------------------------------------
  const handleConnectEmail = async () => {
    setBusyId(EMAIL_ID);
    setError(null);
    try {
      await connectEmailProvider({
        provider: emailProvider,
        apiKey: emailKey.trim(),
        fromEmail: fromEmail.trim() || undefined,
        fromName: fromName.trim() || undefined,
      });
      setEmailKey("");
      setNotice(
        `Email provider connected. Campaigns you approve will be sent via your ${emailProviderLabel(emailProvider)} account.`
      );
      await loadIntegrations();
    } catch (err: any) {
      setError(err?.message || "Could not connect the email provider.");
    } finally {
      setBusyId(null);
    }
  };

  const gaRow = rowFor(GA_ID);
  const gscRow = rowFor(GSC_ID) || (gscStatus as any);
  const facebookRow = rowFor(FACEBOOK_ID);
  const instagramRow = rowFor(INSTAGRAM_ID);
  const tiktokRow = rowFor(TIKTOK_ID);
  const linkedinRow = rowFor(LINKEDIN_ID);
  const emailRow = rowFor(EMAIL_ID);

  const fmtNum = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n));

  // TEMPORARY lock: while integrations are being set up, non-admin users
  // see a "coming soon" screen instead of the connect catalogue. The
  // admin account (info@ahbeeagency.com) keeps full access so setup and
  // testing can continue. Remove this block to unlock for everyone.
  if (!authLoading && !isAdmin) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <Card className="border-orange-500/40">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-orange-500/10">
              <Lock className="h-6 w-6 text-orange-500" />
            </div>
            <CardTitle>Integrations are coming soon</CardTitle>
            <CardDescription>
              We are still setting up connections to Google Analytics, Google Search Console,
              Facebook, Instagram, TikTok, LinkedIn and email providers. This page will open up
              here as soon as setup is finished — no action needed from you.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <Badge variant="secondary" className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-orange-500" />
              Coming soon
            </Badge>
            <p className="text-center text-xs text-muted-foreground">
              Everything else in Ahbee AI works as normal in the meantime.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Integrations</h1>
          <p className="text-muted-foreground">
            Tap Connect, pick how you want to sign in, and you are done. Google, Facebook,
            Instagram, TikTok, LinkedIn and email all work the same simple way.
          </p>
        </div>
        <Button onClick={() => setConnectOpen(true)} className="shrink-0">
          Connect an account
        </Button>
      </div>

      <ConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        onChoose={handleConnectChoice}
        busy={Boolean(busyId)}
        canUseSearchConsole={canUseVisibility}
      />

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
                  Connected. Now choose which GA4 property to sync.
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
                  {gaRow?.status === "error" ? "Reconnect with Google" : "Connect with Google"}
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
                    Connected. Now choose which verified property to sync.
                  </p>
                )}
                {gscRow?.status === "pending" && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                    Waiting for Google sign in to complete. If you closed the Google window, click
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
                      ? "Reconnect with Google"
                      : gscRow?.status === "pending"
                        ? "Continue with Google"
                        : "Connect with Google"}
                  </Button>
                )}
              </CardFooter>
            </Card>
          )}

          {/* ---------------- Facebook ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">Facebook</CardTitle>
                  <CardDescription className="text-xs">Social Media</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Type your Facebook Page name or username, then sign in with Facebook to verify it
                is yours and link the Page for insights. No Google connection needed.
              </p>
              {facebookRow?.status !== "connected" && (
                <Input
                  value={facebookUsername}
                  onChange={(e) => setFacebookUsername(e.target.value)}
                  placeholder="Your Facebook Page name or username"
                  aria-label="Facebook username"
                  autoComplete="off"
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={facebookRow} />
                <ConnectedSince row={facebookRow} />
              </div>
              <AccountLine row={facebookRow} label="Page" />
              <ErrorNote row={facebookRow} />

              {facebookRow?.status === "connected" && (
                <div className="space-y-2">
                  <Button variant="outline" size="sm" onClick={loadFacebookReport} disabled={facebookLoadingData} className="w-full">
                    {facebookLoadingData ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-2" />}
                    Load Page insights
                  </Button>
                  {facebookData?.facebook && (
                    <p className="text-xs text-muted-foreground">
                      {facebookData.facebook.insights.length > 0
                        ? `${facebookData.facebook.insights.length} insight series loaded for ${facebookData.facebook.account_name || "your Page"}.`
                        : `No insight series returned yet for ${facebookData.facebook.account_name || "your Page"}.`}
                    </p>
                  )}
                </div>
              )}
            </CardContent>
            <CardFooter>
              {facebookRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(FACEBOOK_ID, PROVIDER_LABELS[FACEBOOK_ID])} disabled={busyId === FACEBOOK_ID} className="w-full">
                  {busyId === FACEBOOK_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={() => startOAuth(FACEBOOK_ID, startFacebookConnect)} disabled={busyId === FACEBOOK_ID} className="w-full">
                  {busyId === FACEBOOK_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  {facebookRow?.status === "error" ? "Reconnect Facebook" : "Connect with Facebook"}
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
                Type your Instagram username, then sign in with Instagram to verify it is yours
                and link the account for profile insights. No Google connection needed.
              </p>
              {instagramRow?.status !== "connected" && (
                <Input
                  value={instagramUsername}
                  onChange={(e) => setInstagramUsername(e.target.value)}
                  placeholder="Your Instagram username (e.g. @yourbrand)"
                  aria-label="Instagram username"
                  autoComplete="off"
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={instagramRow} />
                <ConnectedSince row={instagramRow} />
              </div>
              <AccountLine row={instagramRow} label="Account" />
              {instagramData?.instagram && (
                <p className="text-xs text-muted-foreground">
                  {instagramData.instagram.followers_count != null
                    ? `${fmtNum(instagramData.instagram.followers_count)} followers`
                    : "Profile loaded"}
                  {instagramData.instagram.media_count != null ? ` · ${fmtNum(instagramData.instagram.media_count)} posts` : ""}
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
                <Button onClick={() => startOAuth(INSTAGRAM_ID, startInstagramConnect)} disabled={busyId === INSTAGRAM_ID} className="w-full">
                  {busyId === INSTAGRAM_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  {instagramRow?.status === "error" ? "Reconnect Instagram" : "Connect with Instagram"}
                </Button>
              )}
            </CardFooter>
          </Card>

          {/* ---------------- TikTok ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Music2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">TikTok</CardTitle>
                  <CardDescription className="text-xs">Social Media</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Type your TikTok username, then sign in with TikTok to verify it is yours and link
                the account for profile stats. No Google connection needed.
              </p>
              {tiktokRow?.status !== "connected" && (
                <Input
                  value={tiktokUsername}
                  onChange={(e) => setTiktokUsername(e.target.value)}
                  placeholder="Your TikTok username (e.g. @yourbrand)"
                  aria-label="TikTok username"
                  autoComplete="off"
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={tiktokRow} />
                <ConnectedSince row={tiktokRow} />
              </div>
              <AccountLine row={tiktokRow} label="Account" />
              {tiktokData?.tiktok && (
                <p className="text-xs text-muted-foreground">
                  {tiktokData.tiktok.follower_count != null
                    ? `${fmtNum(tiktokData.tiktok.follower_count)} followers`
                    : "Profile loaded"}
                  {tiktokData.tiktok.video_count != null ? ` · ${fmtNum(tiktokData.tiktok.video_count)} videos` : ""}
                  {tiktokData.tiktok.likes_count != null ? ` · ${fmtNum(tiktokData.tiktok.likes_count)} likes` : ""}
                </p>
              )}
              <ErrorNote row={tiktokRow} />
            </CardContent>
            <CardFooter>
              {tiktokRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(TIKTOK_ID, PROVIDER_LABELS[TIKTOK_ID])} disabled={busyId === TIKTOK_ID} className="w-full">
                  {busyId === TIKTOK_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={() => startOAuth(TIKTOK_ID, startTikTokConnect)} disabled={busyId === TIKTOK_ID} className="w-full">
                  {busyId === TIKTOK_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  {tiktokRow?.status === "error" ? "Reconnect TikTok" : "Connect with TikTok"}
                </Button>
              )}
            </CardFooter>
          </Card>

          {/* ---------------- LinkedIn ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">LinkedIn</CardTitle>
                  <CardDescription className="text-xs">Social Media</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Type your LinkedIn username or public profile name, then sign in with LinkedIn to
                verify it is yours and link the profile. No Google connection needed.
              </p>
              {linkedinRow?.status !== "connected" && (
                <Input
                  value={linkedinUsername}
                  onChange={(e) => setLinkedinUsername(e.target.value)}
                  placeholder="Your LinkedIn username or profile name"
                  aria-label="LinkedIn username"
                  autoComplete="off"
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={linkedinRow} />
                <ConnectedSince row={linkedinRow} />
              </div>
              <AccountLine row={linkedinRow} label="Profile" />
              {linkedinData?.linkedin?.headline && (
                <p className="text-xs text-muted-foreground">{linkedinData.linkedin.headline}</p>
              )}
              <ErrorNote row={linkedinRow} />
            </CardContent>
            <CardFooter>
              {linkedinRow?.status === "connected" ? (
                <Button variant="destructive" onClick={() => handleDisconnect(LINKEDIN_ID, PROVIDER_LABELS[LINKEDIN_ID])} disabled={busyId === LINKEDIN_ID} className="w-full">
                  {busyId === LINKEDIN_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Disconnect
                </Button>
              ) : (
                <Button onClick={() => startOAuth(LINKEDIN_ID, startLinkedInConnect)} disabled={busyId === LINKEDIN_ID} className="w-full">
                  {busyId === LINKEDIN_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  {linkedinRow?.status === "error" ? "Reconnect LinkedIn" : "Connect with LinkedIn"}
                </Button>
              )}
            </CardFooter>
          </Card>

          {/* ---------------- Email Marketing ---------------- */}
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base">Email Marketing</CardTitle>
                  <CardDescription className="text-xs">Email</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">
                Connect your Sender, Brevo or MailerLite account. Paste your API key and we verify
                it with the provider, then store it encrypted on the server.
              </p>
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                <p className="font-medium text-foreground">What is an API key, in plain words?</p>
                <p className="mt-1">
                  Think of it as a private password that lets Ahbee AI send email through your own
                  account. You copy it from Sender, Brevo or MailerLite, paste it here once, and we
                  check it works. We store it encrypted on the server and only use it when you
                  approve a campaign. Never share it in chat or email.
                </p>
                <p className="mt-2">
                  Where to find it: sign in to your provider, open Settings or API settings, create
                  or copy the API key, then paste it here. Sender, Brevo and MailerLite all have
                  free plans to start.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge row={emailRow} />
                <ConnectedSince row={emailRow} />
              </div>
              {emailRow?.status === "connected" && (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-green-500" />
                  <span>
                    Connected via{" "}
                    <span className="font-medium text-foreground">
                      {emailProviderLabel(emailRow.email_provider)}
                    </span>
                    {emailRow.account_id ? (
                      <>
                        {" "}as{" "}
                        <span className="font-medium text-foreground">
                          {emailRow.account_name && emailRow.account_name !== emailProviderLabel(emailRow.email_provider)
                            ? `${emailRow.account_name} <${emailRow.account_id}>`
                            : emailRow.account_id}
                        </span>
                      </>
                    ) : null}
                  </span>
                </p>
              )}
              <ErrorNote row={emailRow} />

              {emailRow?.status !== "connected" && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor="email-provider" className="text-xs">Email provider</Label>
                    <Select value={emailProvider} onValueChange={(v) => setEmailProvider(v as EmailProviderKey)}>
                      <SelectTrigger id="email-provider" className="w-full">
                        <SelectValue placeholder="Choose a provider" />
                      </SelectTrigger>
                      <SelectContent>
                        {EMAIL_PROVIDER_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label} ({opt.hint})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="email-key" className="text-xs">{emailProviderLabel(emailProvider)} API key</Label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="email-key"
                        type="password"
                        placeholder="Paste your API key"
                        value={emailKey}
                        onChange={(e) => setEmailKey(e.target.value)}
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
                    Sender, Brevo and MailerLite all have free plans. Use a verified sending domain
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
                <Button onClick={handleConnectEmail} disabled={busyId === EMAIL_ID || !emailKey.trim()} className="w-full">
                  {busyId === EMAIL_ID ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Connect Email Provider
                </Button>
              )}
            </CardFooter>
          </Card>
        </div>
      )}

      <div className="bg-muted rounded-lg p-4">
        <h3 className="font-semibold mb-2 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4" /> How linking stays secure
        </h3>
        <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
          <li>
            Connecting signs you in with the provider and links the account here. There are no
            setup steps and no connection requests to wait on.
          </li>
          <li>
            Google services use read only access. OAuth tokens are encrypted on the server and are
            never exposed to the browser.
          </li>
          <li>
            Facebook, Instagram, TikTok and LinkedIn each use their own sign in. Your tokens are
            encrypted at rest and refreshed on the server when they expire.
          </li>
          <li>
            Your email API key is verified with Sender, Brevo or MailerLite, encrypted on the
            server, and only used to send campaigns you explicitly approve.
          </li>
        </ul>
      </div>
    </div>
  );
}
