import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db, isAffiliate } = await getWalletIdentity(event);
  if (!isAffiliate) throw createError({ statusCode: 403, statusMessage: "Approved affiliate access required." });
  await requireWalletUnlock(event, userId, db);
  const query = getQuery(event);
  const withdrawalId = typeof query.withdrawalId === "string" ? query.withdrawalId : "";
  if (!/^[0-9a-f-]{36}$/i.test(withdrawalId)) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal request." });
  const { data, error } = await db.from("wallet_withdrawals").select("status,receipt_path").eq("id", withdrawalId).eq("user_id", userId).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load the payment receipt." });
  if (!data || data.status !== "paid" || !data.receipt_path) throw createError({ statusCode: 404, statusMessage: "No payment receipt is available for this withdrawal." });
  const download = query.download === "true";
  const { data: signed, error: signingError } = await db.storage.from("wallet-withdrawal-receipts").createSignedUrl(data.receipt_path, 300, download ? { download: true } : undefined);
  if (signingError || !signed?.signedUrl) throw createError({ statusCode: 503, statusMessage: "Could not securely open the payment receipt." });
  return { url: signed.signedUrl };
});
