import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate) throw createError({ statusCode: 403, statusMessage: "Approved affiliate access required." });
  await requireWalletUnlock(event, userId, db);
  const { data, error } = await db.from("wallet_affiliate_bank_details")
    .select("bank_name,account_name,account_number,updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load your private payout details." });
  return { bankDetails: data || null };
});
