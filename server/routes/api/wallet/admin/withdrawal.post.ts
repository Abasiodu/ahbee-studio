import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ withdrawalId?: string; decision?: string }>(event);
  if (!body?.withdrawalId || !/^[0-9a-f-]{36}$/i.test(body.withdrawalId) || !["approve", "reject"].includes(body.decision || "")) {
    throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal review." });
  }
  const { data, error } = await db.rpc("wallet_review_withdrawal", { p_admin: userId, p_withdrawal: body.withdrawalId, p_decision: body.decision });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "This withdrawal is no longer reviewable." });
  return { ok: true };
});
