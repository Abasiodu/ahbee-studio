import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { createWalletUnlock, getWalletIdentity, hashWalletPin, requireWalletUnlock, verifyWalletPin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const body = await readBody<{ currentPin?: string; pin?: string; confirmPin?: string }>(event);
  await requireWalletUnlock(event, userId, db);
  if (!/^\d{4}$/.test(body?.pin || "") || body?.pin !== body?.confirmPin || body.pin === body.currentPin) {
    throw createError({ statusCode: 400, statusMessage: "Enter a new four-digit PIN and confirm it." });
  }
  await verifyWalletPin(userId, body.currentPin, db);
  const { data: credential, error: lookupError } = await db.from("wallet_pin_credentials").select("pin_hash").eq("user_id", userId).single();
  if (lookupError || !credential) throw createError({ statusCode: 503, statusMessage: "Wallet security is temporarily unavailable." });
  const { salt, hash } = await hashWalletPin(body.pin);
  const { data, error } = await db.rpc("wallet_set_pin", {
    p_user_id: userId,
    p_salt: `\\x${salt.toString("hex")}`,
    p_pin_hash: `\\x${hash.toString("hex")}`,
    p_expected_hash: credential.pin_hash,
  });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: "Could not update the wallet PIN. Please try again." });
  await createWalletUnlock(event, userId, db);
  return { ok: true };
});
