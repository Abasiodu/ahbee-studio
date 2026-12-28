import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  const query = getQuery(event);
  const userId = typeof query.userId === "string" ? query.userId : "";
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw createError({ statusCode: 400, statusMessage: "Invalid affiliate account." });
  const { data, error } = await db.from("wallet_affiliate_bank_details").select("bank_name,account_name,account_number,updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load private payout details." });
  return { bankDetails: data || null };
});
