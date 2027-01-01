import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { createWalletUnlock, getWalletIdentity, hashWalletPin, verifyAccountPassword } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const body = await readBody<{ password?: string; captchaToken?: string; pin?: string; confirmPin?: string }>(event);
  if (!/^\d{4}$/.test(body?.pin || "") || body?.pin !== body?.confirmPin) {
    throw createError({ statusCode: 400, statusMessage: "Choose and confirm a four-digit PIN." });
  }
  await verifyAccountPassword(userId, body?.password, body?.captchaToken);
  const { salt, hash } = await hashWalletPin(body.pin);
  const { error } = await db.rpc("wallet_set_pin", {
    p_user_id: userId,
    p_salt: `\\x${salt.toString("hex")}`,
    p_pin_hash: `\\x${hash.toString("hex")}`,
    p_verified_reset: true,
  });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not reset your wallet PIN." });
  await createWalletUnlock(event, userId, db);
  return { ok: true };
});
