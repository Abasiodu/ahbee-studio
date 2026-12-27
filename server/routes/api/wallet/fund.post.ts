import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody, createError, getRequestURL } from "nitro/h3";
import { getServiceClient } from "../../../utils/gsc";
import { getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";
import { paystackFetch } from "../../../utils/paystack";
import { getRegisteredWalletCountry, walletCurrencyForCountry } from "../../../utils/wallet-currency";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const currency = walletCurrencyForCountry(await getRegisteredWalletCountry(userId, db));
  if (!currency) throw createError({ statusCode: 409, statusMessage: "Confirm your registered country before funding your wallet." });
  const body = await readBody<{ amountNaira?: number; amount?: number; currency?: string; pin?: string }>(event);
  if (body?.currency && body.currency !== currency) throw createError({ statusCode: 403, statusMessage: "Funding currency does not match your registered wallet currency." });
  const amount = currency === "USD" ? body?.amount : body?.amountNaira;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < (currency === "USD" ? 10 : 1000) || amount > (currency === "USD" ? 10000 : 1000000) || Math.round(amount * 100) !== amount * 100) {
    throw createError({ statusCode: 400, statusMessage: currency === "USD" ? "Enter an amount between $10.00 and $10,000.00." : "Enter an amount between ₦1,000 and ₦1,000,000." });
  }
  await requireWalletUnlock(event, userId, db);
  await verifyWalletPin(userId, body?.pin, db);
  const amountMinor = Math.round(amount * 100);
  const supabase = getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData.user?.email) throw createError({ statusCode: 401, statusMessage: "Could not verify the signed-in account." });
  const reference = `ahbee_wallet_${randomUUID().replaceAll("-", "")}`;
  const table = currency === "USD" ? "wallet_currency_transactions" : "wallet_transactions";
  const values = currency === "USD"
    ? { user_id: userId, reference, currency, kind: "funding", amount_minor: amountMinor, status: "pending", description: "USD wallet funding via Paystack" }
    : { user_id: userId, reference, kind: "funding", amount_kobo: amountMinor, status: "pending", description: "Wallet funding via Paystack" };
  const { error: insertError } = await supabase.from(table).insert(values);
  if (insertError) throw createError({ statusCode: 503, statusMessage: "Could not start wallet funding. Please try again." });
  try {
    const transaction = await paystackFetch("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({ email: userData.user.email, amount: amountMinor, currency, channels: ["card", "bank", "bank_transfer", "ussd", "payattitude", "apple_pay"], reference, callback_url: `${getRequestURL(event).origin}/wallet?tab=activity&wallet=funding`, metadata: { user_id: userId, purpose: "wallet_funding", wallet_currency: currency } }),
    });
    const authorizationUrl = transaction?.data?.authorization_url;
    if (typeof authorizationUrl !== "string") throw new Error("Paystack did not return a checkout URL.");
    return { authorizationUrl, reference, currency };
  } catch (error) {
    await supabase.from(table).update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("status", "pending");
    throw error;
  }
});
