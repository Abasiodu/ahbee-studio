import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getPaystackConfig } from "../../../../utils/paystack";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{
    minimumNaira?: number;
    fixedFeeNaira?: number;
    feeBasisPoints?: number;
    withdrawalsEnabled?: boolean;
    internationalWithdrawalsEnabled?: boolean;
    commissionBasisPoints?: number;
    recurringCommissionsEnabled?: boolean;
  }>(event);
  if (!Number.isSafeInteger(body?.minimumNaira) || body.minimumNaira! < 0 || body.minimumNaira! > 100_000_000 ||
      !Number.isSafeInteger(body?.fixedFeeNaira) || body.fixedFeeNaira! < 0 || body.fixedFeeNaira! > 100_000_000 ||
      !Number.isInteger(body?.feeBasisPoints) || body.feeBasisPoints! < 0 || body.feeBasisPoints! > 10000 ||
      !Number.isInteger(body?.commissionBasisPoints) || body.commissionBasisPoints! < 0 || body.commissionBasisPoints! > 10000 ||
      typeof body?.withdrawalsEnabled !== "boolean" || body?.internationalWithdrawalsEnabled !== false ||
      typeof body?.recurringCommissionsEnabled !== "boolean") {
    throw createError({ statusCode: 400, statusMessage: "Invalid wallet settings. International withdrawals are not enabled." });
  }
  if (body.withdrawalsEnabled) getPaystackConfig();
  const { data, error } = await db.rpc("wallet_update_settings", {
    p_admin_id: userId,
    p_minimum_kobo: body.minimumNaira! * 100,
    p_fixed_fee_kobo: body.fixedFeeNaira! * 100,
    p_fee_basis_points: body.feeBasisPoints,
    p_withdrawals_enabled: body.withdrawalsEnabled,
    p_commission_basis_points: body.commissionBasisPoints,
    p_recurring_enabled: body.recurringCommissionsEnabled,
  });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not save wallet settings." });
  const { error: internationalError } = await db.from("wallet_withdrawal_settings").update({
    international_withdrawals_enabled: body.internationalWithdrawalsEnabled,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  }).eq("singleton", true);
  if (internationalError) throw createError({ statusCode: 503, statusMessage: "Could not update international withdrawal availability." });
  return { ok: true };
});
