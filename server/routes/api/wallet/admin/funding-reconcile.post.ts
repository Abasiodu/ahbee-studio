import { defineHandler } from "nitro";
import { reconcilePendingWalletFunding } from "../../../../utils/wallet";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  await requireVerifiedWalletAdmin(event);
  return reconcilePendingWalletFunding(100);
});