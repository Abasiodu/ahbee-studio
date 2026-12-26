import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ caseId?: string; note?: string }>(event);
  if (!body?.caseId || !/^[0-9a-f-]{36}$/i.test(body.caseId) || typeof body.note !== "string" || body.note.trim().length < 12 || body.note.length > 1000) {
    throw createError({ statusCode: 400, statusMessage: "Add a detailed reconciliation note (at least 12 characters)." });
  }
  const { data, error } = await db.rpc("wallet_resolve_reconciliation_case", { p_admin: userId, p_case_id: body.caseId, p_note: body.note.trim() });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "This reconciliation case is no longer open." });
  return { ok: true };
});
