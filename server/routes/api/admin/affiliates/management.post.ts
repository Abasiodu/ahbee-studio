import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ action?: string; userId?: string; code?: string; reason?: string; commissionBasisPoints?: number; recurringCommissionsEnabled?: boolean; reapplyAfterDays?: number }>(event);
  if (!body?.action) throw createError({ statusCode: 400, statusMessage: "Choose an affiliate management action." });
  if (body.action === "code") {
    if (typeof body.userId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.userId) || typeof body.code !== "string") throw createError({ statusCode: 400, statusMessage: "Enter an affiliate and a unique code." });
    const { data, error } = await db.rpc("wallet_admin_update_affiliate_code", { p_admin: userId, p_user: body.userId, p_code: body.code.trim().toUpperCase() });
    if (error || !data) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not update affiliate code." });
    return { ok: true, code: data.code };
  }
  if (body.action === "suspend" || body.action === "reactivate") {
    if (typeof body.userId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.userId) || typeof body.reason !== "string" || body.reason.trim().length < 3) throw createError({ statusCode: 400, statusMessage: "A valid affiliate and administrative reason are required." });
    const { data, error } = await db.rpc("wallet_admin_set_affiliate_status", { p_admin: userId, p_user: body.userId, p_action: body.action, p_reason: body.reason.trim() });
    if (error || !data) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not change affiliate status." });
    return { ok: true, ...data };
  }
  if (body.action === "settings") {
    if (!Number.isInteger(body.commissionBasisPoints) || body.commissionBasisPoints! < 0 || body.commissionBasisPoints! > 10000 || !Number.isInteger(body.reapplyAfterDays) || body.reapplyAfterDays! < 0 || body.reapplyAfterDays! > 3650 || typeof body.recurringCommissionsEnabled !== "boolean") {
      throw createError({ statusCode: 400, statusMessage: "Enter valid commission and reapplication settings." });
    }
    const [{ data: currentRate, error: rateReadError }, { data: currentPolicy, error: policyReadError }] = await Promise.all([
      db.from("wallet_referral_settings").select("commission_basis_points,recurring_commissions_enabled").eq("singleton", true).single(),
      db.from("affiliate_application_settings").select("reapply_after_days").eq("singleton", true).single(),
    ]);
    if (rateReadError || policyReadError) throw createError({ statusCode: 503, statusMessage: "Could not load current affiliate settings." });
    const [{ error: rateError }, { error: policyError }] = await Promise.all([
      db.from("wallet_referral_settings").update({ commission_basis_points: body.commissionBasisPoints, recurring_commissions_enabled: body.recurringCommissionsEnabled, updated_by: userId, updated_at: new Date().toISOString() }).eq("singleton", true),
      db.from("affiliate_application_settings").update({ reapply_after_days: body.reapplyAfterDays, updated_by: userId, updated_at: new Date().toISOString() }).eq("singleton", true),
    ]);
    if (rateError || policyError) throw createError({ statusCode: 503, statusMessage: "Could not save affiliate settings." });
    const { error: auditError } = await db.from("wallet_financial_audit").insert({ actor_user_id: userId, event_type: "affiliate_program_settings_updated", details: { previousCommissionBasisPoints: currentRate.commission_basis_points, commissionBasisPoints: body.commissionBasisPoints, previousReapplyAfterDays: currentPolicy.reapply_after_days, reapplyAfterDays: body.reapplyAfterDays, recurringCommissionsEnabled: body.recurringCommissionsEnabled } });
    if (auditError) throw createError({ statusCode: 503, statusMessage: "Settings saved but the audit record could not be written." });
    return { ok: true };
  }
  throw createError({ statusCode: 400, statusMessage: "Unsupported affiliate management action." });
});
