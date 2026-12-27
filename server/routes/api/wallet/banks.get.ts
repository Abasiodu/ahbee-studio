import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { paystackFetch } from "../../../utils/paystack";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const { data: recipients, error } = await db.from("wallet_bank_recipients")
    .select("id,bank_code,bank_name,account_name,account_last4,created_at")
    .eq("user_id", userId).eq("active", true).order("created_at", { ascending: false });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load saved bank accounts." });
  if (!isWalletPayoutCountry(await getRegisteredWalletCountry(userId, db))) return { recipients: recipients || [], banks: [] };

  const bankResponse = await paystackFetch("/bank?country=nigeria&currency=NGN&perPage=100");
  const banks = (bankResponse.data || []).filter((bank: any) => bank.active && bank.code).map((bank: any) => ({ code: bank.code, name: bank.name }));
  return { recipients: recipients || [], banks };
});
