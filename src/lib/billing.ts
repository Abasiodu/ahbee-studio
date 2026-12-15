import { getFreshAccessToken } from "@/lib/supabase";

export type BillingStatus = {
  plan: string;
  status: string;
  provider: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  isPremium: boolean;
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

export async function getBillingStatus(): Promise<BillingStatus> {
  let res = await fetch("/api/billing/status", {
    headers: await authHeaders(),
  });
  if (res.status === 401) {
    res = await fetch("/api/billing/status", {
      headers: await authHeaders(true),
    });
  }
  if (!res.ok) {
    const data: any = await res.json().catch(() => null);
    throw new Error(
      data?.statusMessage || data?.message || `Request failed (HTTP ${res.status})`
    );
  }
  return res.json();
}
