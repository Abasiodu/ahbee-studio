import { createError } from "nitro/h3";
import {
  consumeOAuthState as consumeSharedOAuthState,
  createOAuthState as createSharedOAuthState,
  decryptStoredSecret,
  encryptSecret,
  getAppOrigin,
  getGoogleConfig,
  getIntegrationRow as getSharedIntegrationRow,
  getServiceClient,
  getValidGoogleToken,
  GSC_PROVIDER,
  setIntegrationError as setSharedIntegrationError,
  verifyUser,
  verifyUserWithClient,
} from "./integrations";

export { GSC_PROVIDER, getAppOrigin, getGoogleConfig, getServiceClient, verifyUser, verifyUserWithClient };
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export async function getIntegrationRow(userId: string, client?: any) {
  return getSharedIntegrationRow(userId, GSC_PROVIDER, client);
}

export async function setIntegrationError(userId: string, message: string, client?: any) {
  return setSharedIntegrationError(userId, GSC_PROVIDER, message, client);
}

export async function getValidAccessToken(userId: string, client?: any): Promise<string> {
  return getValidGoogleToken(userId, GSC_PROVIDER, client);
}

export async function googleFetch(
  userId: string,
  path: string,
  init?: RequestInit,
  client?: any
): Promise<any> {
  const accessToken = await getValidAccessToken(userId, client);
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
      await setIntegrationError(userId, message, client);
    }
    throw createError({ statusCode: res.status >= 400 && res.status < 600 ? res.status : 502, statusMessage: message });
  }
  return data;
}

/**
 * GSC OAuth state helpers. Thin wrappers over the shared multi provider
 * implementation in ./integrations (state nonces are provider bound).
 */
export async function createOAuthState(userId: string, client?: any): Promise<string> {
  return createSharedOAuthState(userId, GSC_PROVIDER, client);
}

export async function consumeOAuthState(state: string, client?: any): Promise<string | null> {
  return consumeSharedOAuthState(state, GSC_PROVIDER, client);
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
