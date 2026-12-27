import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { listNigerianBanks } from "../../../utils/paystack-banks";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const [recipientResult, country] = await Promise.all([
    db.from("wallet_bank_recipients").select("id,bank_code,bank_name,account_name,account_last4,created_at")
      .eq("user_id", userId).eq("active", true).order("created_at", { ascending: false }),
    getRegisteredWalletCountry(userId, db),
  ]);
  if (recipientResult.error) throw createError({ statusCode: 503, statusMessage: "Could not load saved bank accounts." });
  if (!isWalletPayoutCountry(country)) return { recipients: recipientResult.data || [], banks: [] };
  const banks = await listNigerianBanks();
  return { recipients: recipientResult.data || [], banks: banks.map(({ code, name }) => ({ code: String(code), name: String(name) })) };
});
