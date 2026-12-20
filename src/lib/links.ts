/**
 * Central place for building the app's public links.
 *
 * Production links always use the canonical domain so they stay short,
 * trustworthy and ad-ready. Local previews keep the current origin so
 * links remain clickable while testing.
 */
export const APP_ORIGIN = "https://ai.ahbeeagency.com";

// Ambiguous characters (0/O, 1/I) are left out to keep codes easy to read.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function appOrigin(): string {
  if (typeof window === "undefined") return APP_ORIGIN;
  const host = window.location.hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
  return isLocal ? window.location.origin : APP_ORIGIN;
}

export function appLink(path: string): string {
  return new URL(path, appOrigin()).href;
}

export function createShortCode(length = 7): string {
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  let code = "";
  for (const value of values) {
    code += CODE_ALPHABET[value % CODE_ALPHABET.length];
  }
  return code;
}

export function channelInviteLink(token: string): string {
  return appLink(`/invite/${encodeURIComponent(token)}`);
}

export function referralLink(code: string): string {
  return appLink(`/register?ref=${encodeURIComponent(code)}`);
}

export function publishedSiteLink(slug: string): string {
  return appLink(`/sites/${slug}`);
}
