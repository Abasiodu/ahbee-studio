import { defineHandler } from "nitro";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";
import { getPaystackConfig, paystackFetch } from "../../../../utils/paystack";

function message(error: unknown) {
  return error && typeof error === "object" && "statusMessage" in error && typeof error.statusMessage === "string"
    ? error.statusMessage
    : error instanceof Error ? error.message : "Paystack request failed.";
}

export default defineHandler(async (event) => {
  await requireVerifiedWalletAdmin(event);
  let secretKey: string;
  try {
    ({ secretKey } = getPaystackConfig());
  } catch (error) {
    return { configured: false, mode: "unavailable", balance: null, transferApiAccess: false, error: message(error) };
  }
  const mode = secretKey.startsWith("sk_test_") ? "test" : secretKey.startsWith("sk_live_") ? "live" : "unrecognized";
  const [balanceResult, transferResult] = await Promise.allSettled([
    paystackFetch("/balance"),
    paystackFetch("/transfer?perPage=1"),
  ]);
  const balanceData = balanceResult.status === "fulfilled" && Array.isArray(balanceResult.value?.data)
    ? balanceResult.value.data.map((item: any) => ({ currency: String(item.currency || "").toUpperCase(), balanceMinor: Number(item.balance || 0) }))
    : null;
  return {
    configured: true,
    mode,
    balance: balanceData,
    balanceError: balanceResult.status === "rejected" ? message(balanceResult.reason) : null,
    transferApiAccess: transferResult.status === "fulfilled",
    transferApiError: transferResult.status === "rejected" ? message(transferResult.reason) : null,
  };
});
