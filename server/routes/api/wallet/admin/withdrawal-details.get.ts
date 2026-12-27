import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId: adminId, db } = await requireVerifiedWalletAdmin(event);
  const id = getQuery(event).withdrawalId;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal." });
  const { data: withdrawal, error: withdrawalError } = await db.from("wallet_withdrawals").select("id,user_id,reference").eq("id", id).maybeSingle();
  if (withdrawalError) throw createError({ statusCode: 503, statusMessage: "Could not verify payout details." });
  if (!withdrawal) throw createError({ statusCode: 404, statusMessage: "Withdrawal not found." });
  const { data, error } = await db.from("wallet_withdrawal_private_details")
    .select("bank_name,account_name,account_number,created_at").eq("withdrawal_id", id).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load private payout details." });
  if (!data) throw createError({ statusCode: 404, statusMessage: "Private payout details are unavailable for this historical withdrawal." });
  const { error: auditError } = await db.from("wallet_financial_audit").insert({
    actor_user_id: adminId, subject_user_id: withdrawal.user_id, event_type: "withdrawal_bank_details_viewed", reference: withdrawal.reference,
    details: { withdrawal_id: withdrawal.id },
  });
  if (auditError) throw createError({ statusCode: 503, statusMessage: "Could not audit payout-detail access." });
  return { bankDetails: data };
});
