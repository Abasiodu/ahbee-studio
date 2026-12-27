import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { getServiceClient, verifyUser } from "../../../utils/gsc";

export default defineHandler(async (event) => {
  const body = await readBody<{ acceptTerms?: boolean }>(event);
  if (body?.acceptTerms !== true) throw createError({ statusCode: 400, statusMessage: "Accept the affiliate programme terms before applying." });
  const userId = await verifyUser(event);
  const db = getServiceClient();
  const [{ data: userResult, error: userError }, { data: profile, error: profileError }, { data: previous, error: previousError }, { data: program, error: programError }, { data: code, error: codeError }] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.from("profiles").select("full_name,first_name,last_name").eq("id", userId).maybeSingle(),
    db.from("affiliate_applications").select("status,applied_at").eq("user_id", userId).order("applied_at", { ascending: false }).limit(1),
    db.from("affiliate_application_settings").select("reapply_after_days").eq("singleton", true).single(),
    db.from("referral_codes").select("code").eq("owner_id", userId).eq("active", true).maybeSingle(),
  ]);
  if (userError || !userResult.user || profileError || previousError || programError || codeError) throw createError({ statusCode: 503, statusMessage: "Could not verify your affiliate application." });
  if (userResult.user.email_confirmed_at == null) throw createError({ statusCode: 403, statusMessage: "Confirm your registered account email before applying." });
  if (code?.code) throw createError({ statusCode: 409, statusMessage: "This account already has an active affiliate code." });
  const latest = previous?.[0];
  if (latest?.status === "pending") throw createError({ statusCode: 409, statusMessage: "Your affiliate application is already pending." });
  if (latest?.status === "approved") throw createError({ statusCode: 409, statusMessage: "This account is already an approved affiliate." });
  if (latest?.status === "suspended") throw createError({ statusCode: 403, statusMessage: "Affiliate privileges for this account are suspended." });
  const reapplyAfterDays = Number(program?.reapply_after_days || 0);
  if (latest?.status === "declined" && Date.now() < new Date(latest.applied_at).getTime() + reapplyAfterDays * 86400000) {
    throw createError({ statusCode: 403, statusMessage: `You may reapply after ${new Date(new Date(latest.applied_at).getTime() + reapplyAfterDays * 86400000).toLocaleDateString()}.` });
  }
  const { data: application, error: insertError } = await db.from("affiliate_applications").insert({ user_id: userId, status: "pending", terms_accepted_at: new Date().toISOString() }).select("id,status,applied_at").single();
  if (insertError || !application) throw createError({ statusCode: insertError?.code === "23505" ? 409 : 503, statusMessage: insertError?.code === "23505" ? "Your affiliate application is already pending." : "Could not submit your application." });
  const name = profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || userResult.user.user_metadata?.full_name || userResult.user.user_metadata?.name || "Ahbee AI member";
  const { error: auditError } = await db.from("wallet_financial_audit").insert({ subject_user_id: userId, event_type: "affiliate_application_submitted", details: { application_id: application.id } });
  if (auditError) throw createError({ statusCode: 503, statusMessage: "Application submitted but could not be audited." });
  const { error: notificationError } = await db.from("notifications").insert({ user_id: userId, type: "affiliate_application_submitted", entity_type: "affiliate_application", entity_id: application.id });
  if (notificationError) throw createError({ statusCode: 503, statusMessage: "Application submitted but notification could not be recorded." });
  const { data: admins, error: adminError } = await db.from("admin_users").select("user_id");
  if (!adminError && admins?.length) {
    await db.from("notifications").insert(admins.map((admin: { user_id: string }) => ({ user_id: admin.user_id, type: "affiliate_application_new", actor_id: userId, entity_type: "affiliate_application", entity_id: application.id })));
  }
  return { application: { ...application, applicantName: name, applicantEmail: userResult.user.email }, message: "Your affiliate application has been submitted. You will be notified once it has been reviewed." };
});
