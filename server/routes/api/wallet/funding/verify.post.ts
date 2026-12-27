import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../../utils/wallet-security";
import { applyVerifiedWalletFunding, getWalletFundingByReference } from "../../../../utils/wallet";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const body = await readBody<{ reference?: string }>(event);
  if (typeof body?.reference !== "string") throw createError({ statusCode: 400, statusMessage: "Payment reference is required." });
  const currency = await getWalletFundingByReference(body.reference, userId);
  if (!currency) throw createError({ statusCode: 404, statusMessage: "This payment does not belong to your account." });
  const credited = await applyVerifiedWalletFunding(body.reference, userId);
  return { ok: credited, currency, status: credited ? "success" : "pending" };
});