import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate) throw createError({ statusCode: 403, statusMessage: "Approved affiliate access required." });
  await requireWalletUnlock(event, userId, db);
  const country = await getRegisteredWalletCountry(userId, db);
  if (!isWalletPayoutCountry(country)) throw createError({ statusCode: 403, statusMessage: "Manual bank withdrawals are currently available only to Nigerian affiliates." });
  const body = await readBody<{ pin?: string; bankName?: string; accountName?: string; accountNumber?: string }>(event);
  await consumeWalletRateLimit(userId, "recipient", db);
  await verifyWalletPin(userId, body?.pin, db);
  const bankName = typeof body?.bankName === "string" ? body.bankName.trim() : "";
  const accountName = typeof body?.accountName === "string" ? body.accountName.trim() : "";
  const accountNumber = typeof body?.accountNumber === "string" ? body.accountNumber.trim() : "";
  if (bankName.length < 2 || bankName.length > 120 || accountName.length < 2 || accountName.length > 120 || !/^\d{8,20}$/.test(accountNumber)) {
    throw createError({ statusCode: 400, statusMessage: "Enter a bank name, account holder name, and valid account number." });
  }
  const { error } = await db.from("wallet_affiliate_bank_details").upsert({
    user_id: userId, bank_name: bankName, account_name: accountName, account_number: accountNumber, updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not save your private bank details." });
  const { error: auditError } = await db.from("wallet_financial_audit").insert({ subject_user_id: userId, event_type: "affiliate_bank_details_updated", details: { bank_name: bankName, account_last4: accountNumber.slice(-4) } });
  if (auditError) throw createError({ statusCode: 503, statusMessage: "Could not audit your payout-detail update." });
  return { ok: true, bankDetails: { bank_name: bankName, account_name: accountName, account_number: accountNumber } };
});
