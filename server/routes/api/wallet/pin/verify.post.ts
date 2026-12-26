import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import { createWalletUnlock, getWalletIdentity, verifyWalletPin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  const body = await readBody<{ pin?: string }>(event);
  await verifyWalletPin(userId, body?.pin, db);
  await createWalletUnlock(event, userId, db);
  return { ok: true };
});
