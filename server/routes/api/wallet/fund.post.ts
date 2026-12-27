import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody, createError, getRequestURL } from "nitro/h3";
import { getServiceClient } from "../../../utils/gsc";
import { getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";
import { paystackFetch } from "../../../utils/paystack";
import { getRegisteredWalletCountry, walletCurrencyForCountry } from "../../../utils/wallet-currency";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  if (walletCurrencyForCountry(await getRegisteredWalletCountry(userId, db)) !== "NGN") {
    throw createError({ statusCode: 409, statusMessage: "USD wallet funding is unavailable until the USD ledger is enabled. Your NGN balance remains unchanged." });
  }
  const body = await readBody<{ amountNaira?: number; pin?: string }>(event);
  const amountNaira = body?.amountNaira;
  if (!Number.isSafeInteger(amountNaira) || !amountNaira || amountNaira < 1000 || amountNaira > 1000000) {
    throw createError({ statusCode: 400, statusMessage: "Enter an amount between ₦1,000 and ₦1,000,000." });
  }
  await requireWalletUnlock(event, userId, db);
  await verifyWalletPin(userId, body?.pin, db);

  const amountKobo = amountNaira * 100;
  const supabase = getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData.user?.email) throw createError({ statusCode: 401, statusMessage: "Could not verify the signed-in account." });

  const reference = `ahbee_wallet_${randomUUID().replaceAll("-", "")}`;
  const { error: insertError } = await supabase.from("wallet_transactions").insert({
    user_id: userId,
    reference,
    kind: "funding",
    amount_kobo: amountKobo,
    status: "pending",
    description: "Wallet funding via Paystack",
  });
  if (insertError) throw createError({ statusCode: 503, statusMessage: "Could not start wallet funding. Please try again." });

  try {
    const transaction = await paystackFetch("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: userData.user.email,
        amount: amountKobo,
        currency: "NGN",
        channels: ["card", "bank", "bank_transfer", "ussd", "payattitude", "apple_pay"],
        reference,
        callback_url: `${getRequestURL(event).origin}/wallet?tab=activity&wallet=funding`,
        metadata: { user_id: userId, purpose: "wallet_funding" },
      }),
    });
    const authorizationUrl = transaction?.data?.authorization_url;
    if (typeof authorizationUrl !== "string") throw new Error("Paystack did not return a checkout URL.");
    return { authorizationUrl, reference };
  } catch (error) {
    await supabase.from("wallet_transactions").update({ status: "failed", processed_at: new Date().toISOString() }).eq("reference", reference).eq("status", "pending");
    throw error;
  }
});
