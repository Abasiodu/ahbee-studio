import { createError } from "nitro/h3";

type NgnUsdRate = { usdToNgn: number; asOf: string; source: "ExchangeRate-API" };

let cachedRate: { value: NgnUsdRate; expiresAt: number } | null = null;

export async function getNgnUsdRate(): Promise<NgnUsdRate | null> {
  if (cachedRate && cachedRate.expiresAt > Date.now()) return cachedRate.value;

  try {
    const response = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const data = await response.json() as { result?: string; base_code?: string; rates?: { NGN?: number }; time_last_update_unix?: number };
    const usdToNgn = data.rates?.NGN;
    const updatedAt = Number(data.time_last_update_unix) * 1000;
    const age = Date.now() - updatedAt;
    if (data.result !== "success" || data.base_code !== "USD" || !Number.isFinite(usdToNgn) || !usdToNgn || !Number.isFinite(updatedAt) || age < 0 || age > 48 * 60 * 60 * 1000) return null;

    const value: NgnUsdRate = { usdToNgn, asOf: new Date(updatedAt).toISOString(), source: "ExchangeRate-API" };
    cachedRate = { value, expiresAt: Date.now() + 60 * 60 * 1000 };
    return value;
  } catch {
    return null;
  }
}

export function isWalletPayoutCountry(country: unknown): boolean {
  if (typeof country !== "string") return false;
  const value = country.trim().toUpperCase();
  return value === "NG" || value === "NGA" || /\bnigeria\b/i.test(country.trim());
}

export function walletCurrencyForCountry(country: unknown): "NGN" | "USD" | null {
  if (typeof country !== "string" || !country.trim()) return null;
  return isWalletPayoutCountry(country) ? "NGN" : "USD";
}

export async function getRegisteredWalletCountry(userId: string, db: any): Promise<string | null> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw createError({ statusCode: 503, statusMessage: "Could not verify your registered country." });
  const metadata = data.user.user_metadata || {};
  for (const key of ["country_name", "country", "country_code"]) {
    const country = metadata[key];
    if (typeof country === "string" && country.trim()) return country.trim();
  }
  return null;
}

export function estimatedNgnMinorToUsdMinor(amountNgnKobo: number, usdToNgn: number): number {
  return Math.round(amountNgnKobo / usdToNgn);
}
