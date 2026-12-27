import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  const id = getQuery(event).withdrawalId;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal." });
  const { data, error } = await db.from("wallet_withdrawal_private_details")
    .select("bank_name,account_name,account_number,created_at").eq("withdrawal_id", id).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load private payout details." });
  if (!data) throw createError({ statusCode: 404, statusMessage: "Private payout details are unavailable for this historical withdrawal." });
  return { bankDetails: data };
});
