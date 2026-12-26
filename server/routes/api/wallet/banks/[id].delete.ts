import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { consumeWalletRateLimit, getWalletIdentity, requireWalletUnlock, verifyWalletPin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await requireWalletUnlock(event, userId, db);
  const body = await readBody<{ pin?: string }>(event);
  await consumeWalletRateLimit(userId, "recipient", db);
  await verifyWalletPin(userId, body?.pin, db);
  const id = getRouterParam(event, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "Payout account not found." });
  const { data, error } = await db.from("wallet_bank_recipients").update({ active: false }).eq("id", id).eq("user_id", userId).eq("active", true).select("id").maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not remove this payout account." });
  if (!data) throw createError({ statusCode: 404, statusMessage: "Payout account not found." });
  return { ok: true };
});
