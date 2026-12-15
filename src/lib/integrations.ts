import { getFreshAccessToken } from "@/lib/supabase";

/**
 * Client helpers for account linking (Google Analytics, Google Search
 * Console, Facebook, Instagram, TikTok, LinkedIn, email). All calls go to
 * the server with the user Bearer token. OAuth tokens and API keys never
 * touch the browser.
 */

export type IntegrationProvider =
  | "google_analytics"
  | "google_search_console"
  | "facebook"
  | "instagram"
  | "tiktok"
  | "linkedin"
  | "email_provider";

export type EmailProviderKey = "sender" | "brevo" | "mailerlite" | "resend";

export interface IntegrationStatus {
  id: string;
  provider: string;
  status: string;
  connected_at: string | null;
  property_id: string | null;
  property_name: string | null;
  account_id: string | null;
  account_name: string | null;
  google_email: string | null;
  email_provider: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface GaProperty {
  id: string;
  name: string;
  account: string;
}

export interface GaData {
  property: string;
  property_id: string;
  startDate: string;
  endDate: string;
  totals: { sessions: number; users: number; pageViews: number; conversions: number };
  daily: Array<{
    date: string;
    sessions: number;
    users: number;
    pageViews: number;
    avgSessionDuration: number;
    conversions: number;
  }>;
}

export interface FacebookData {
  facebook: {
    account_name: string | null;
    account_id: string | null;
    insights: Array<{ name?: string; values?: Array<{ value?: number }> }>;
  } | null;
}

export interface InstagramData {
  instagram: {
    account_name: string | null;
    account_id: string | null;
    username?: string | null;
    followers_count?: number | null;
    media_count?: number | null;
    biography?: string | null;
  } | null;
}

export interface TikTokData {
  tiktok: {
    account_name: string | null;
    account_id: string | null;
    display_name?: string | null;
    bio?: string | null;
    follower_count?: number | null;
    following_count?: number | null;
    likes_count?: number | null;
    video_count?: number | null;
  } | null;
}

export interface LinkedInData {
  linkedin: {
    account_name: string | null;
    account_id: string | null;
    name?: string | null;
    email?: string | null;
    headline?: string | null;
    picture?: string | null;
  } | null;
}

async function authHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const token = await getFreshAccessToken(forceRefresh);
  if (!token) throw new Error("You need to sign in first.");
  return { Authorization: `Bearer ${token}` };
}

async function parseError(res: Response): Promise<never> {
  const data: any = await res.json().catch(() => ({}));
  let message = data.statusMessage || data.message || `Request failed (${res.status})`;
  if (/HTTPError|Internal Server Error/i.test(message)) {
    message =
      "The server hit a problem starting sign in. Please try again in a moment. If it keeps happening, the server may need its database keys checked.";
  }
  throw new Error(message);
}

async function apiGet<T>(path: string): Promise<T> {
  let res = await fetch(path, { headers: await authHeaders() });
  if (res.status === 401) {
    // Token may have expired between retrieval and the server check.
    // Refresh once and retry with a fresh token before giving up.
    res = await fetch(path, { headers: await authHeaders(true) });
  }
  if (!res.ok) await parseError(res);
  return res.json();
}

async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeaders(forceRefresh)) },
      body: body ? JSON.stringify(body) : undefined,
    });
  let res = await doFetch(false);
  if (res.status === 401) {
    res = await doFetch(true);
  }
  if (!res.ok) await parseError(res);
  return res.json();
}

/** All integration statuses for the signed in user (public safe fields only). */
export async function getAllIntegrationStatuses(): Promise<IntegrationStatus[]> {
  const data = await apiGet<{ integrations: IntegrationStatus[] }>("/api/integrations/status");
  return data.integrations || [];
}

export async function disconnectIntegration(provider: IntegrationProvider): Promise<void> {
  await apiPost("/api/integrations/disconnect", { provider });
}

// --- Google Analytics -------------------------------------------------------

export async function startGaConnect(): Promise<string> {
  const data = await apiPost<{ authUrl: string }>("/api/integrations/ga/start");
  return data.authUrl;
}

export async function getGaProperties(): Promise<GaProperty[]> {
  const data = await apiGet<{ properties: GaProperty[] }>("/api/integrations/ga/properties");
  return data.properties || [];
}

export async function selectGaProperty(propertyId: string, propertyName: string): Promise<void> {
  await apiPost("/api/integrations/ga/select-property", { propertyId, propertyName });
}

export async function getGaData(startDate?: string, endDate?: string): Promise<GaData> {
  return apiPost<GaData>("/api/integrations/ga/data", { startDate, endDate });
}

// --- Facebook ---------------------------------------------------------------

export async function startFacebookConnect(username?: string): Promise<string> {
  const data = await apiPost<{ authUrl: string }>("/api/integrations/facebook/start", {
    username: username?.trim() || undefined,
  });
  return data.authUrl;
}

export async function getFacebookData(): Promise<FacebookData> {
  return apiPost<FacebookData>("/api/integrations/facebook/data");
}

// --- Instagram --------------------------------------------------------------

export async function startInstagramConnect(username?: string): Promise<string> {
  const data = await apiPost<{ authUrl: string }>("/api/integrations/instagram/start", {
    username: username?.trim() || undefined,
  });
  return data.authUrl;
}

export async function getInstagramData(): Promise<InstagramData> {
  return apiPost<InstagramData>("/api/integrations/instagram/data");
}

// --- TikTok -----------------------------------------------------------------

export async function startTikTokConnect(username?: string): Promise<string> {
  const data = await apiPost<{ authUrl: string }>("/api/integrations/tiktok/start", {
    username: username?.trim() || undefined,
  });
  return data.authUrl;
}

export async function getTikTokData(): Promise<TikTokData> {
  return apiPost<TikTokData>("/api/integrations/tiktok/data");
}

// --- LinkedIn ---------------------------------------------------------------

export async function startLinkedInConnect(username?: string): Promise<string> {
  const data = await apiPost<{ authUrl: string }>("/api/integrations/linkedin/start", {
    username: username?.trim() || undefined,
  });
  return data.authUrl;
}

export async function getLinkedInData(): Promise<LinkedInData> {
  return apiPost<LinkedInData>("/api/integrations/linkedin/data");
}

// --- Email (Sender, Brevo, MailerLite) --------------------------------------

export async function connectEmailProvider(input: {
  provider: EmailProviderKey;
  apiKey: string;
  fromEmail?: string;
  fromName?: string;
}): Promise<void> {
  await apiPost("/api/integrations/email/connect", input);
}
