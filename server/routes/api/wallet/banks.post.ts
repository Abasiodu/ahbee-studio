import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { paystackFetch } from "../../../utils/paystack";
import { resolveNigerianAccount } from "../../../utils/paystack-banks";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const country = await getRegisteredWalletCountry(userId, db);
  if (!country) throw createError({ statusCode: 409, statusMessage: "Confirm your registered country before adding a bank account." });
  if (!isWalletPayoutCountry(country)) throw createError({ statusCode: 403, statusMessage: "Paystack bank payouts are currently available only for accounts registered in Nigeria." });
  const body = await readBody<{ pin?: string; accountNumber?: string; bankCode?: string; confirmedAccountName?: string }>(event);
  await consumeWalletRateLimit(userId, "recipient", db);
  await verifyWalletPin(userId, body?.pin, db);
  if (!/^\d{10}$/.test(body?.accountNumber || "") || typeof body?.bankCode !== "string" || !/^[a-zA-Z0-9_-]{2,24}$/.test(body.bankCode) || typeof body.confirmedAccountName !== "string") {
    throw createError({ statusCode: 400, statusMessage: "Verify the bank details and confirm the account holder's name before saving." });
  }
  const { count, error: countError } = await db.from("wallet_bank_recipients").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("active", true);
  if (countError) throw createError({ statusCode: 503, statusMessage: "Could not check saved bank accounts." });
  if ((count || 0) >= 5) throw createError({ statusCode: 409, statusMessage: "You can save up to five payout accounts." });

  const { bank, accountName } = await resolveNigerianAccount(body.accountNumber, body.bankCode);
  if (accountName.normalize("NFKC").trim().toLocaleLowerCase() !== body.confirmedAccountName.normalize("NFKC").trim().toLocaleLowerCase()) {
    throw createError({ statusCode: 409, statusMessage: "The Paystack-verified account name changed. Verify the details again before saving." });
  }
  const recipient = await paystackFetch("/transferrecipient", {
    method: "POST",
    body: JSON.stringify({ type: "nuban", name: accountName, account_number: body.accountNumber, bank_code: body.bankCode, currency: "NGN" }),
  });
  const recipientCode = recipient.data?.recipient_code;
  if (typeof recipientCode !== "string" || !recipientCode) throw createError({ statusCode: 502, statusMessage: "Paystack did not return a transfer recipient code." });
  const { data, error } = await db.from("wallet_bank_recipients").insert({
    user_id: userId,
    paystack_recipient_code: recipientCode,
    bank_code: body.bankCode,
    bank_name: bank.name,
    account_name: accountName,
    account_last4: body.accountNumber.slice(-4),
  }).select("id,bank_code,bank_name,account_name,account_last4,created_at").single();
  if (error) throw createError({ statusCode: 503, statusMessage: error.code === "23505" ? "This Paystack recipient is already saved." : "Paystack verified the account, but Ahbee could not save it." });
  return { recipient: data };
});
