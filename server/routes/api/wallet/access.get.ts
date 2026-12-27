import { defineHandler } from "nitro";
import { getWalletIdentity } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  await getWalletIdentity(event);
  return { eligible: true };
});
