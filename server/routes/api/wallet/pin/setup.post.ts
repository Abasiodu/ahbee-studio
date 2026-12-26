import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getWalletIdentity, hashWalletPin, createWalletUnlock } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const body = await readBody<{ pin?: string; confirmPin?: string }>(event);
  if (!/^\d{4}$/.test(body?.pin || "") || body?.pin !== body?.confirmPin) {
    throw createError({ statusCode: 400, statusMessage: "Choose and confirm a four-digit PIN." });
  }
  const { data: existing, error: lookupError } = await db.from("wallet_pin_credentials").select("user_id").eq("user_id", userId).maybeSingle();
  if (lookupError) throw createError({ statusCode: 503, statusMessage: "Wallet security is temporarily unavailable." });
  if (existing) throw createError({ statusCode: 409, statusMessage: "A wallet PIN already exists. Use change or reset PIN." });
  const { salt, hash } = await hashWalletPin(body.pin);
  const { error } = await db.rpc("wallet_set_pin", { p_user_id: userId, p_salt: `\\x${salt.toString("hex")}`, p_pin_hash: `\\x${hash.toString("hex")}` });
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not create your wallet PIN." });
  await createWalletUnlock(event, userId, db);
  return { ok: true };
});
