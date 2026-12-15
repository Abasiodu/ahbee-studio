import { defineHandler } from "nitro";
import { verifyUser } from "../../../utils/gsc";
import { getSubscriptionRow } from "../../../utils/paystack";
import { isAdminUser, isPlanActive, normalizePlan } from "../../../utils/plans";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);

  // Temporary administrator testing mode: admins report as Business Pro so
  // the frontend unlocks every feature. The subscriptions row is untouched.
  if (await isAdminUser(userId)) {
    const now = new Date();
    const end = new Date(now);
    end.setFullYear(end.getFullYear() + 1);
    return {
      plan: "business_pro",
      status: "active",
      provider: "admin",
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: end.toISOString(),
      cancelAtPeriodEnd: false,
      isPremium: true,
    };
  }

  const row = await getSubscriptionRow(userId);

  if (!row) {
    return {
      plan: "free",
      status: "inactive",
      provider: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      isPremium: false,
    };
  }

  const premium = isPlanActive(row);
  return {
    plan: premium ? normalizePlan(row.plan) : "free",
    status: row.status,
    provider: row.provider,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    isPremium: premium,
  };
});
