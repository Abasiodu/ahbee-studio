import { defineHandler } from "nitro";
import { clearWalletUnlock, getWalletIdentity } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await getWalletIdentity(event);
  await clearWalletUnlock(event, userId, db);
  return { ok: true };
});
