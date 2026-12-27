import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { paystackFetch } from "../../../../utils/paystack";
import { getRegisteredWalletCountry, isWalletPayoutCountry } from "../../../../utils/wallet-currency";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

function paystackFailure(error: unknown) {
  return error as { statusMessage?: string; paystackRejected?: boolean };
}

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ withdrawalId?: string; otp?: string }>(event);
  if (!body?.withdrawalId || !/^[0-9a-f-]{36}$/i.test(body.withdrawalId)) throw createError({ statusCode: 400, statusMessage: "Invalid withdrawal." });
  const [{ data: withdrawal, error: withdrawalError }, { data: settings, error: settingsError }] = await Promise.all([
    db.from("wallet_withdrawals").select("id,user_id,reference,net_kobo,paystack_recipient_code,paystack_transfer_code,status").eq("id", body.withdrawalId).maybeSingle(),
    db.from("wallet_withdrawal_settings").select("withdrawals_enabled").eq("singleton", true).single(),
  ]);
  if (withdrawalError || settingsError) throw createError({ statusCode: 503, statusMessage: "Could not verify payout details." });
  if (!withdrawal || settings?.withdrawals_enabled !== true) throw createError({ statusCode: 409, statusMessage: "This payout is unavailable or withdrawals are disabled." });
  const country = await getRegisteredWalletCountry(withdrawal.user_id, db);
  if (!country) throw createError({ statusCode: 409, statusMessage: "The user must confirm their registered country before payout." });
  if (!isWalletPayoutCountry(country)) {
    throw createError({ statusCode: 403, statusMessage: "Paystack payouts are currently supported only for users registered in Nigeria." });
  }

  if (withdrawal.status === "processing" && withdrawal.paystack_transfer_code && typeof body.otp === "string") {
    if (!/^\d{4,8}$/.test(body.otp)) throw createError({ statusCode: 400, statusMessage: "Enter the transfer authorization OTP sent by Paystack." });
    try {
      const response = await paystackFetch("/transfer/finalize_transfer", {
        method: "POST",
        body: JSON.stringify({ transfer_code: withdrawal.paystack_transfer_code, otp: body.otp }),
      });
      const transfer = response?.data;
      if (transfer?.transfer_code) {
        const { error } = await db.rpc("wallet_record_transfer_submission", { p_admin: userId, p_reference: withdrawal.reference, p_transfer_code: transfer.transfer_code, p_provider_status: String(transfer.status || "pending") });
        if (error) throw createError({ statusCode: 503, statusMessage: `Paystack accepted the OTP, but Ahbee could not record the transfer: ${error.message}` });
      }
      return { ok: true, status: transfer?.status || "pending", transferCode: transfer?.transfer_code || withdrawal.paystack_transfer_code, requiresOtp: false };
    } catch (error) {
      const details = paystackFailure(error);
      throw createError({ statusCode: 502, statusMessage: details.statusMessage || "Paystack did not finalize this transfer. It remains reserved for safe retry." });
    }
  }

  if (withdrawal.status !== "approved") {
    throw createError({ statusCode: 409, statusMessage: withdrawal.status === "processing" && withdrawal.paystack_transfer_code
      ? "Paystack requires OTP authorization. Submit the OTP to finalize this existing transfer; do not start another payout."
      : "This payout is already in progress or is no longer approved. Check Paystack before retrying." });
  }

  const { data: started, error: startError } = await db.rpc("wallet_mark_transfer_started", { p_admin: userId, p_reference: withdrawal.reference });
  if (startError || started !== true) throw createError({ statusCode: 409, statusMessage: startError?.message || "This payout was already started or is on hold." });
  try {
    const response = await paystackFetch("/transfer", {
      method: "POST",
      body: JSON.stringify({ source: "balance", amount: Number(withdrawal.net_kobo), recipient: withdrawal.paystack_recipient_code, reason: "Ahbee wallet withdrawal", reference: withdrawal.reference }),
    });
    const transfer = response?.data;
    if (typeof transfer?.transfer_code !== "string" || !transfer.transfer_code) {
      throw createError({ statusCode: 502, statusMessage: "Paystack did not return a transfer code. Funds remain reserved while this submission is reconciled; do not retry yet." });
    }
    const { error: recordError } = await db.rpc("wallet_record_transfer_submission", {
      p_admin: userId,
      p_reference: withdrawal.reference,
      p_transfer_code: transfer.transfer_code,
      p_provider_status: String(transfer.status || "pending"),
    });
    if (recordError) throw createError({ statusCode: 503, statusMessage: `Paystack returned transfer ${transfer.transfer_code}, but Ahbee could not record it. Funds remain reserved; reconcile before retrying. ${recordError.message}` });
    const requiresOtp = String(transfer.status || "").toLowerCase() === "otp";
    return { ok: true, status: transfer.status || "pending", transferCode: transfer.transfer_code, requiresOtp };
  } catch (error) {
    const details = paystackFailure(error);
    if (details.paystackRejected) {
      const { data: restored, error: restoreError } = await db.rpc("wallet_fail_transfer_submission", {
        p_admin: userId,
        p_reference: withdrawal.reference,
        p_reason: String(details.statusMessage || "Paystack rejected transfer submission").slice(0, 1000),
      });
      if (restoreError || restored !== true) throw createError({ statusCode: 503, statusMessage: `Paystack rejected the transfer (${details.statusMessage || "request rejected"}), but Ahbee could not confirm the reserved funds were restored. Contact support before retrying.` });
      throw createError({ statusCode: 502, statusMessage: `Paystack rejected the transfer and the reservation was restored: ${details.statusMessage || "Review Paystack's response."}` });
    }
    throw createError({ statusCode: 502, statusMessage: `${details.statusMessage || "The Paystack transfer request failed."} The outcome may be uncertain; funds remain reserved. Check the Paystack dashboard before retrying.` });
  }
});
