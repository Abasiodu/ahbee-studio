import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { sendAffiliateStatusEmail } from "../../../../utils/affiliate-email";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId: adminId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ applicationId?: string; decision?: string; reason?: string; code?: string }>(event);
  if (!body?.applicationId || !/^[0-9a-f-]{36}$/i.test(body.applicationId) || !["approve", "decline"].includes(body.decision || "")) {
    throw createError({ statusCode: 400, statusMessage: "Choose a valid application and decision." });
  }
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (body.decision === "decline" && reason.length < 3) throw createError({ statusCode: 400, statusMessage: "Provide a reason before declining an application." });
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (code && !/^[A-Z0-9]{4,32}$/.test(code)) throw createError({ statusCode: 400, statusMessage: "Affiliate codes must contain 4 to 32 letters or numbers." });
  const { data: application, error: applicationError } = await db.from("affiliate_applications").select("user_id").eq("id", body.applicationId).maybeSingle();
  if (applicationError) throw createError({ statusCode: 503, statusMessage: "Could not load the application." });
  if (!application) throw createError({ statusCode: 404, statusMessage: "Application not found." });
  const { data, error } = await db.rpc("wallet_admin_review_affiliate_application", { p_admin: adminId, p_application: body.applicationId, p_decision: body.decision, p_reason: reason, p_code: code });
  if (error || !data) throw createError({ statusCode: 409, statusMessage: error?.message || "Could not review this application." });
  const { data: userResult } = await db.auth.admin.getUserById(application.user_id);
  const { data: profile } = await db.from("profiles").select("full_name,first_name,last_name").eq("id", application.user_id).maybeSingle();
  const name = profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || userResult.user?.user_metadata?.full_name || userResult.user?.user_metadata?.name || "Ahbee AI member";
  let emailSent = false;
  if (userResult.user?.email) {
    try { emailSent = await sendAffiliateStatusEmail(event, { to: userResult.user.email, status: data.status, name, reason: data.reason || reason, code: data.code }); } catch { emailSent = false; }
  }
  return { ok: true, status: data.status, code: data.code || null, emailSent };
});
