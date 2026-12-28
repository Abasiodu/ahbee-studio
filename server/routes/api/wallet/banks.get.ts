import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../utils/wallet-currency";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";
import { paystackFetch } from "../../../utils/paystack";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate || !isWalletPayoutCountry(await getRegisteredWalletCountry(userId, db))) {
    throw createError({ statusCode: 403, statusMessage: "Nigerian affiliate access required." });
  }
  await requireWalletUnlock(event, userId, db);
  const result = await paystackFetch("/bank?country=nigeria&perPage=100");
  const banks = (Array.isArray(result?.data) ? result.data : [])
    .filter((bank: any) => typeof bank?.name === "string" && bank.name.trim())
    .map((bank: any) => ({ name: bank.name.trim(), code: String(bank.code || "") }))
    .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
  if (!banks.length) throw createError({ statusCode: 502, statusMessage: "The Nigerian bank directory is temporarily unavailable." });
  return { banks };
});
