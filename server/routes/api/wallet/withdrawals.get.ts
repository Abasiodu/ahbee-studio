import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate) throw createError({ statusCode: 403, statusMessage: "Approved affiliate access required." });
  await requireWalletUnlock(event, userId, db);
  const { data, error } = await db.from("wallet_withdrawals")
    .select("id,reference,requested_kobo,status,created_at,paid_at,rejection_reason,transfer_reference,bank_name,account_name,account_last4")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load withdrawal history." });
  return { withdrawals: data || [] };
});
