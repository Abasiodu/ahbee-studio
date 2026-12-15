import { supabase } from "@/lib/supabase";

/**
 * Client helpers for account linking (Google Analytics, Google Search
 * Console, Meta/Facebook, Instagram, Resend email). All calls go to the
 * server with the user's Bearer token; OAuth tokens and API keys never
 * touch the browser.
 */

export type IntegrationProvider =
  | "google_analytics"
  | "google_search_console"
  | "meta_facebook"
  | "instagram"
  | "email_provider";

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

export interface MetaData {
  facebook: {
    account_name: string | null;
    account_id: string | null;
    insights: Array<{ name?: string; values?: Array<{ value?: number }> }>;
  } | null;
  instagram: {
    account_name: string | null;
    account_id: string | null;
    username?: string | null;
    followers_count?: number | null;
    media_count?: number | null;
  } | null;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("You need to sign in first.");
  return { Authorization: `Bearer ${token}` };
}

async function parseError(res: Response): Promise<never> {
  const data: any = await res.json().catch(() => ({}));
  throw new Error(data.statusMessage || data.message || `Request failed (${res.status})`);
}

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: await authHeaders() });
  if (!res.ok) await parseError(res);
  return res.json();
}

async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

/** All integration statuses for the signed-in user (public-safe fields only). */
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

// --- Meta / Facebook / Instagram -------------------------------------------

export async function startMetaConnect(): Promise<string> {
  const data = await apiPost<{ authUrl: string }>("/api/integrations/meta/start");
  return data.authUrl;
}

export async function getMetaData(): Promise<MetaData> {
  return apiPost<MetaData>("/api/integrations/meta/data");
}

// --- Email (Resend) ---------------------------------------------------------

export async function connectEmailProvider(input: {
  apiKey: string;
  fromEmail?: string;
  fromName?: string;
}): Promise<void> {
  await apiPost("/api/integrations/email/connect", input);
}
