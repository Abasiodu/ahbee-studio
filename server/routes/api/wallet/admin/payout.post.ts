import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { paystackFetch } from "../../../../utils/paystack";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../../utils/wallet-currency";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ withdrawalId?: string }>(event);
  if (!body?.withdrawalId || !/^[0-9a-f-]{36}$/i.test(body.withdrawalId)) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal." });
  const [{ data: withdrawal, error: withdrawalError }, { data: settings, error: settingsError }] = await Promise.all([
    db.from("wallet_withdrawals").select("id,user_id,reference,net_kobo,paystack_recipient_code,status").eq("id", body.withdrawalId).maybeSingle(),
    db.from("wallet_withdrawal_settings").select("withdrawals_enabled").eq("singleton", true).single(),
  ]);
  if (withdrawalError || settingsError) throw createError({ statusCode: 503, statusMessage: "Could not verify payout details." });
  if (!withdrawal || withdrawal.status !== "approved" || settings?.withdrawals_enabled !== true) {
    throw createError({ statusCode: 409, statusMessage: "This payout is not approved or withdrawals are disabled." });
  }
  if (!isWalletPayoutCountry(await getRegisteredWalletCountry(withdrawal.user_id, db))) {
    throw createError({ statusCode: 403, statusMessage: "Paystack payouts are currently supported only for users registered in Nigeria." });
  }
  const { data: started, error: startError } = await db.rpc("wallet_mark_transfer_started", { p_admin: userId, p_reference: withdrawal.reference });
  if (startError || started !== true) throw createError({ statusCode: 409, statusMessage: startError?.message || "This payout was already started or is on hold." });
  const response = await paystackFetch("/transfer", {
    method: "POST",
    body: JSON.stringify({
      source: "balance",
      amount: Number(withdrawal.net_kobo),
      recipient: withdrawal.paystack_recipient_code,
      reason: "Ahbee wallet withdrawal",
      reference: withdrawal.reference,
    }),
  });
  return { ok: true, status: response.data?.status || "pending", transferCode: response.data?.transfer_code || null };
});
