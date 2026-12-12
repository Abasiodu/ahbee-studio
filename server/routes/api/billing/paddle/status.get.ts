import { defineHandler } from "nitro";
import { verifyUser } from "../../../../utils/gsc";
import { getSubscriptionRow, isPremiumActive } from "../../../../utils/paddle";
import { normalizePlan } from "../../../../utils/plans";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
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

  const premium = isPremiumActive(row);
  return {
    // Effective plan: expired/inactive subscriptions resolve to Free.
    plan: premium ? normalizePlan(row.plan) : "free",
    status: row.status,
    provider: row.provider,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    isPremium: premium,
  };
});
