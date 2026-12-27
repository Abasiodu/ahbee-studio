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
  if (!credited) {
    const table = currency === "USD" ? "wallet_currency_transactions" : "wallet_transactions";
    const { data: transaction, error } = await db.from(table).select("status").eq("reference", body.reference).eq("user_id", userId).maybeSingle();
    if (error) throw createError({ statusCode: 503, statusMessage: "Payment was verified but the funding record could not be re-read." });
    return { ok: false, currency, status: transaction?.status || "missing", reason: `The funding RPC did not apply this record; its current status is ${transaction?.status || "missing"}.` };
  }
  return { ok: true, currency, status: "success" };
});