import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getWalletIdentity, requireWalletUnlock } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const { data, error } = await db.from("wallet_pin_credentials").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Wallet security is temporarily unavailable." });
  if (!data) return { hasPin: false, unlocked: false };
  try {
    await requireWalletUnlock(event, userId, db);
    return { hasPin: true, unlocked: true };
  } catch {
    return { hasPin: true, unlocked: false };
  }
});
