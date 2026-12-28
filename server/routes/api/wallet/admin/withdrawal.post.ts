import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ withdrawalId?: string; decision?: string; transferReference?: string; rejectionReason?: string; receiptPath?: string }>(event);
  if (typeof body?.withdrawalId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.withdrawalId)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal request." });
  }
  if (body.decision === "paid") {
    const { data, error } = await db.rpc("wallet_mark_manual_withdrawal_paid_with_receipt", {
      p_admin: userId,
      p_withdrawal: body.withdrawalId,
      p_transfer_reference: body.transferReference,
      p_receipt_path: body.receiptPath,
    });
    if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "Only an approved, unpaid withdrawal with a private receipt can be marked paid." });
    return { ok: true, status: "paid" };
  }
  if (body.decision !== "approve" && body.decision !== "reject") {
    throw createError({ statusCode: 400, statusMessage: "Choose approve, reject, or paid." });
  }
  const { data, error } = await db.rpc("wallet_review_withdrawal_reason", {
    p_admin: userId,
    p_withdrawal: body.withdrawalId,
    p_decision: body.decision,
    p_reason: body.rejectionReason || "",
  });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "This withdrawal is no longer reviewable." });
  return { ok: true, status: body.decision === "approve" ? "approved" : "rejected" };
});
