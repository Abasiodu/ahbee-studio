import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { clearWalletUnlock, getWalletIdentity } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const { data, error } = await db.from("wallet_pin_credentials").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw createError({ statusCode: 503, statusMessage: "Wallet security is temporarily unavailable." });

  await clearWalletUnlock(event, userId, db);
  return { hasPin: !!data, unlocked: false };
});
