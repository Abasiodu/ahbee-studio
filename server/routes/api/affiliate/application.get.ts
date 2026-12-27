import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getServiceClient, verifyUser } from "../../../utils/gsc";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const db = getServiceClient();
  const [{ data: userResult, error: userError }, { data: profile, error: profileError }, { data: applications, error: applicationError }, { data: code, error: codeError }, { data: program, error: programError }, { data: commission, error: commissionError }] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.from("profiles").select("full_name,first_name,last_name").eq("id", userId).maybeSingle(),
    db.from("affiliate_applications").select("id,status,applied_at,reviewed_at,decision_reason").eq("user_id", userId).order("applied_at", { ascending: false }).limit(1),
    db.from("referral_codes").select("code,active").eq("owner_id", userId).eq("active", true).maybeSingle(),
    db.from("affiliate_application_settings").select("reapply_after_days").eq("singleton", true).single(),
    db.from("wallet_referral_settings").select("commission_basis_points").eq("singleton", true).single(),
  ]);
  if (userError || !userResult.user || profileError || applicationError || codeError || programError || commissionError) throw createError({ statusCode: 503, statusMessage: "Could not load affiliate programme status." });
  const user = userResult.user;
  const latest = applications?.[0] || null;
  const country = user.user_metadata?.country_name || user.user_metadata?.country || user.user_metadata?.country_code || null;
  const status = latest?.status === "approved" && code?.code ? "approved" : latest?.status || (code?.code ? "approved" : "not_applied");
  const reapplyAfterDays = Number(program?.reapply_after_days || 0);
  const eligibleAfter = latest?.status === "declined" ? new Date(new Date(latest.applied_at).getTime() + reapplyAfterDays * 86400000) : null;
  return {
    user: { id: user.id, name: profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || user.user_metadata?.full_name || user.user_metadata?.name || "Ahbee AI member", email: user.email || "", registeredAt: user.created_at, country },
    application: latest,
    status,
    code: status === "approved" ? code?.code || null : null,
    canApply: status === "not_applied" || (status === "declined" && !!eligibleAfter && Date.now() >= eligibleAfter.getTime()),
    reapplyAfterDays,
    eligibleAfter: eligibleAfter?.toISOString() || null,
    commissionRate: Number(commission?.commission_basis_points || 0) / 100,
  };
});
