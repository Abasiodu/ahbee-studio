import { getFreshAccessToken } from "@/lib/supabase";

export type GscStatus = {
  id: string;
  provider: string;
  status: "pending" | "connected" | "error" | string;
  connected_at: string | null;
  property_id: string | null;
  property_name: string | null;
  google_email: string | null;
  last_error: string | null;
  updated_at: string | null;
} | null;

export type GscProperty = {
  siteUrl: string;
  permissionLevel: string;
};

export type GscRow = {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type GscData = {
  property: string;
  property_id: string;
  startDate: string;
  endDate: string;
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  topQueries: GscRow[];
  topPages: GscRow[];
  daily: GscRow[];
};

async function authHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const token = await getFreshAccessToken(forceRefresh);
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

/** Fetch with one automatic retry using a refreshed token on a 401. */
async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
  const doFetch = async (forceRefresh: boolean) =>
    fetch(path, {
      ...init,
      headers: { ...(init?.headers || {}), ...(await authHeaders(forceRefresh)) },
    });
  let res = await doFetch(false);
  if (res.status === 401) {
    res = await doFetch(true);
  }
  return res;
}

async function parseError(res: Response): Promise<never> {
  const data: any = await res.json().catch(() => null);
  let message =
    data?.statusMessage || data?.message || `Request failed (HTTP ${res.status})`;
  if (/HTTPError|Internal Server Error/i.test(message)) {
    message =
      "The server hit a problem starting sign in. Please try again in a moment. If it keeps happening, the server may need its database keys checked.";
  }
  throw new Error(message);
}

export async function getGscStatus(): Promise<GscStatus> {
  const res = await authedFetch("/api/integrations/gsc/status");
  if (!res.ok) await parseError(res);
  const data = await res.json();
  return data.integration as GscStatus;
}

export async function getGscProperties(): Promise<GscProperty[]> {
  const res = await authedFetch("/api/integrations/gsc/properties");
  if (!res.ok) await parseError(res);
  const data = await res.json();
  return data.sites || [];
}

export async function selectGscProperty(propertyId: string): Promise<void> {
  const res = await authedFetch("/api/integrations/gsc/select-property", {
    method: "POST",
    body: JSON.stringify({ propertyId, propertyName: propertyId }),
  });
  if (!res.ok) await parseError(res);
}

export async function getGscData(startDate?: string, endDate?: string): Promise<GscData> {
  const res = await authedFetch("/api/integrations/gsc/data", {
    method: "POST",
    body: JSON.stringify({ startDate, endDate }),
  });
  if (!res.ok) await parseError(res);
  return res.json();
}

export async function disconnectGsc(): Promise<void> {
  const res = await authedFetch("/api/integrations/gsc/disconnect", {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!res.ok) await parseError(res);
}

/**
 * Start the Google Search Console OAuth flow. The session token is sent
 * in the Authorization header (never in a URL); the server returns the
 * Google consent URL with a random single-use state nonce.
 */
export async function startGscConnect(): Promise<string> {
  const res = await authedFetch("/api/integrations/gsc/start", {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!res.ok) await parseError(res);
  const data = await res.json();
  if (!data.authUrl) {
    throw new Error("Could not start Google sign-in. Please try again.");
  }
  return data.authUrl as string;
}
