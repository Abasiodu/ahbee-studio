import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { paystackFetch } from "../../../utils/paystack";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  if (!isWalletPayoutCountry(await getRegisteredWalletCountry(userId, db))) throw createError({ statusCode: 403, statusMessage: "Paystack bank payouts are currently available only for accounts registered in Nigeria." });
  const body = await readBody<{ pin?: string; accountNumber?: string; bankCode?: string }>(event);
  await consumeWalletRateLimit(userId, "recipient", db);
  await verifyWalletPin(userId, body?.pin, db);
  if (!/^\d{10}$/.test(body?.accountNumber || "") || typeof body?.bankCode !== "string" || !/^[a-zA-Z0-9_-]{2,24}$/.test(body.bankCode)) {
    throw createError({ statusCode: 400, statusMessage: "Enter a valid Nigerian bank and 10-digit account number." });
  }
  const { count, error: countError } = await db.from("wallet_bank_recipients").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("active", true);
  if (countError) throw createError({ statusCode: 503, statusMessage: "Could not check saved bank accounts." });
  if ((count || 0) >= 5) throw createError({ statusCode: 409, statusMessage: "You can save up to five payout accounts." });

  const [bankResponse, resolved] = await Promise.all([
    paystackFetch("/bank?country=nigeria&currency=NGN&perPage=100"),
    paystackFetch(`/bank/resolve?account_number=${encodeURIComponent(body.accountNumber)}&bank_code=${encodeURIComponent(body.bankCode)}`),
  ]);
  const bank = (bankResponse.data || []).find((item: any) => String(item.code) === body.bankCode && item.active);
  const accountName = typeof resolved.data?.account_name === "string" ? resolved.data.account_name.trim() : "";
  const resolvedNumber = String(resolved.data?.account_number || "");
  if (!bank || !accountName || resolvedNumber.slice(-4) !== body.accountNumber.slice(-4)) {
    throw createError({ statusCode: 422, statusMessage: "Paystack could not verify this bank account." });
  }
  const recipient = await paystackFetch("/transferrecipient", {
    method: "POST",
    body: JSON.stringify({ type: "nuban", name: accountName, account_number: body.accountNumber, bank_code: body.bankCode, currency: "NGN" }),
  });
  const recipientCode = recipient.data?.recipient_code;
  if (typeof recipientCode !== "string" || !recipientCode) throw createError({ statusCode: 502, statusMessage: "Could not save this payout account." });
  const { data, error } = await db.from("wallet_bank_recipients").insert({
    user_id: userId,
    paystack_recipient_code: recipientCode,
    bank_code: body.bankCode,
    bank_name: bank.name,
    account_name: accountName,
    account_last4: body.accountNumber.slice(-4),
  }).select("id,bank_code,bank_name,account_name,account_last4,created_at").single();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not save this payout account." });
  return { recipient: data };
});
