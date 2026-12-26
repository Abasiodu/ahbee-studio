import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { userId, db } = await requireVerifiedWalletAdmin(event);
  const body = await readBody<{ rewardId?: string; decision?: string }>(event);
  if (!body?.rewardId || !/^[0-9a-f-]{36}$/i.test(body.rewardId) || !["approve", "reject"].includes(body.decision || "")) {
    throw createError({ statusCode: 400, statusMessage: "Invalid referral review." });
  }
  const { data, error } = await db.rpc("wallet_review_referral", { p_admin: userId, p_reward: body.rewardId, p_decision: body.decision });
  if (error || data !== true) throw createError({ statusCode: 409, statusMessage: error?.message || "This referral reward is no longer reviewable." });
  return { ok: true };
});
