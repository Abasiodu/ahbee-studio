import { createError } from "nitro/h3";
import {
  consumeOAuthState as consumeSharedOAuthState,
  createOAuthState as createSharedOAuthState,
  decryptStoredSecret,
  encryptSecret,
  getIntegrationRow as getSharedIntegrationRow,
  getServiceClient,
  getValidGoogleToken,
  GSC_PROVIDER,
  setIntegrationError as setSharedIntegrationError,
  verifyUser,
} from "./integrations";

export { GSC_PROVIDER, getServiceClient, verifyUser };
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export async function getIntegrationRow(userId: string) {
  return getSharedIntegrationRow(userId, GSC_PROVIDER);
}

export async function setIntegrationError(userId: string, message: string) {
  return setSharedIntegrationError(userId, GSC_PROVIDER, message);
}

export async function getValidAccessToken(userId: string): Promise<string> {
  return getValidGoogleToken(userId, GSC_PROVIDER);
}

export async function googleFetch(userId: string, path: string, init?: RequestInit): Promise<any> {
  const accessToken = await getValidAccessToken(userId);
  const res = await fetch(`https://searchconsole.googleapis.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Google API error (${res.status})`;
    if (res.status === 401 || res.status === 403) {
      await setIntegrationError(userId, message);
    }
    throw createError({ statusCode: res.status >= 400 && res.status < 600 ? res.status : 502, statusMessage: message });
  }
  return data;
}

/**
 * GSC OAuth state helpers. Thin wrappers over the shared multi provider
 * implementation in ./integrations (state nonces are provider bound).
 */
export async function createOAuthState(userId: string): Promise<string> {
  return createSharedOAuthState(userId, GSC_PROVIDER);
}

export async function consumeOAuthState(state: string): Promise<string | null> {
  return consumeSharedOAuthState(state, GSC_PROVIDER);
}

export function toPublicStatus(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    provider: row.provider,
    status: row.status,
    connected_at: row.connected_at,
    property_id: row.property_id,
    property_name: row.property_name,
    google_email: row.google_email,
    last_error: row.last_error,
    updated_at: row.updated_at,
  };
}

// Re-exported so older GSC routes keep compiling without changes.
export { decryptStoredSecret, encryptSecret };
