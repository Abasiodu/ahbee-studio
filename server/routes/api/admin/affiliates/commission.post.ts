import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ rewardId?: string; currency?: string; source?: string; decision?: string; reason?: string }>(event);
  if (typeof body?.rewardId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.rewardId) || !["NGN", "USD"].includes(body.currency || "") || !["approve", "reject"].includes(body.decision || "") || typeof body.reason !== "string" || body.reason.trim().length < 3) {
    throw createError({ statusCode: 400, statusMessage: "Choose a decision and provide an administrator reason." });
  }
  const rpc = body.currency === "USD" || (body.currency === "NGN" && body.source === "currency") ? "wallet_review_currency_referral" : "wallet_review_referral_reason";
  const { data, error } = await db.rpc(rpc, { p_admin: userId, p_reward: body.rewardId, p_decision: body.decision, p_reason: body.reason.trim() });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "This commission is no longer pending." });
  return { ok: true };
});
