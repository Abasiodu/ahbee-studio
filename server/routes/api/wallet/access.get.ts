import { defineHandler } from "nitro";
import { getWalletIdentity } from "../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { isAffiliate, isAdmin } = await getWalletIdentity(event, true);
  return { eligible: isAffiliate, administrator: isAdmin, canAccess: isAffiliate || isAdmin };
});
