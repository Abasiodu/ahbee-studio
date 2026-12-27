import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate) throw createError({ statusCode: 403, statusMessage: "Approved affiliate access required." });
  await requireWalletUnlock(event, userId, db);
  const body = await readBody<{ withdrawalId?: string }>(event);
  if (typeof body?.withdrawalId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.withdrawalId)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal request." });
  }
  const { data, error } = await db.rpc("wallet_cancel_manual_withdrawal", { p_user: userId, p_withdrawal: body.withdrawalId });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "Only a pending, unapproved request can be cancelled." });
  return { ok: true };
});
