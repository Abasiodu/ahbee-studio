/**
 * Helpers that turn whatever a seller types (a phone number, a @handle, or a
 * full profile link) into a clean, clickable URL for an ad card.
 *
 * WhatsApp numbers are stored as ready-to-open chat links
 * (https://wa.me/<international number>) so viewers can message the seller
 * with one tap. Social handles become profile URLs on their platform.
 */

export interface AdContacts {
  whatsapp_url?: string | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  tiktok_url?: string | null;
  x_url?: string | null;
  email?: string | null;
  phone?: string | null;
}

const clean = (v?: string | null) => (v || "").trim();

/** Keep only digits and a leading +, then drop the + for wa.me links. */
function digitsOnly(value: string): string {
  const trimmed = value.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Normalize a WhatsApp number or chat link into a wa.me URL.
 * Accepts: "0803 123 4567", "+234 803 123 4567", "2348031234567",
 * "https://wa.me/2348031234567", "https://chat.whatsapp.com/AbCdEf".
 * Local Nigerian numbers (leading 0) are converted to +234.
 */
export function normalizeWhatsAppUrl(input?: string | null): string | null {
  const raw = clean(input);
  if (!raw) return null;

  // Group chat invite links are used as-is.
  if (/chat\.whatsapp\.com/i.test(raw)) {
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, "")}`;
  }

  // Extract the number from a wa.me / api.whatsapp.com link if given.
  let candidate = raw;
  const waMatch = raw.match(/(?:wa\.me|api\.whatsapp\.com)[^\d+]*(\+?\d[\d\s-]*)/i);
  if (waMatch) candidate = waMatch[1];

  let digits = digitsOnly(candidate).replace(/^\+/, "");
  if (!digits) return null;

  // Local format: 0803... -> 234803...
  if (digits.startsWith("0")) digits = `234${digits.slice(1)}`;
  // Bare 10-digit local number without the leading 0 (e.g. 8031234567).
  if (digits.length === 10) digits = `234${digits}`;

  if (digits.length < 7 || digits.length > 15) return null;
  return `https://wa.me/${digits}`;
}

/** Turn a handle, @handle, or profile URL into a full profile URL. */
export function normalizeSocialUrl(
  input: string | null | undefined,
  base: string,
  domainHints: string[]
): string | null {
  const raw = clean(input);
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (domainHints.some((d) => url.hostname.toLowerCase().includes(d))) return url.href;
      return null;
    } catch {
      return null;
    }
  }

  // Bare domain link like instagram.com/handle
  const bareDomain = raw.match(/^([\w.-]+\.[a-z]{2,})(\/\S*)?$/i);
  if (bareDomain && domainHints.some((d) => bareDomain[1].toLowerCase().includes(d))) {
    return `https://${raw.replace(/^\/+/, "")}`;
  }

  const handle = raw.replace(/^@/, "").replace(/\s+/g, "");
  if (!handle || handle.includes("/") || handle.includes(" ")) return null;
  return `${base}/${handle}`;
}

export function normalizeInstagramUrl(input?: string | null): string | null {
  return normalizeSocialUrl(input, "https://instagram.com", ["instagram.com"]);
}

export function normalizeFacebookUrl(input?: string | null): string | null {
  return normalizeSocialUrl(input, "https://facebook.com", ["facebook.com", "fb.com", "fb.watch"]);
}

export function normalizeTikTokUrl(input?: string | null): string | null {
  return normalizeSocialUrl(input, "https://tiktok.com", ["tiktok.com"]);
}

export function normalizeXUrl(input?: string | null): string | null {
  return normalizeSocialUrl(input, "https://x.com", ["x.com", "twitter.com"]);
}

export function normalizeEmail(input?: string | null): string | null {
  const raw = clean(input).replace(/^mailto:/i, "");
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : null;
}

/** Phone numbers are stored as typed (trimmed); the card links them via tel:. */
export function normalizePhone(input?: string | null): string | null {
  const raw = clean(input);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 ? raw : null;
}

/** Build the tel: href for a stored phone number. */
export function phoneHref(phone?: string | null): string | null {
  const raw = clean(phone);
  if (!raw) return null;
  const tel = raw.replace(/[^\d+]/g, "");
  return tel.length >= 7 ? `tel:${tel}` : null;
}

/** Normalize every contact field from raw form input into storable values. */
export function normalizeAdContacts(input: {
  whatsapp?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  tiktok?: string | null;
  x?: string | null;
  email?: string | null;
  phone?: string | null;
}): Required<AdContacts> {
  return {
    whatsapp_url: normalizeWhatsAppUrl(input.whatsapp),
    instagram_url: normalizeInstagramUrl(input.instagram),
    facebook_url: normalizeFacebookUrl(input.facebook),
    tiktok_url: normalizeTikTokUrl(input.tiktok),
    x_url: normalizeXUrl(input.x),
    email: normalizeEmail(input.email),
    phone: normalizePhone(input.phone),
  };
}
