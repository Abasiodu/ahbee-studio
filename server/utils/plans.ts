import { createError } from "nitro/h3";
import { getServiceClient } from "./gsc";

export type PlanTier = "free" | "growth" | "business_pro";

export const PLAN_RANK: Record<PlanTier, number> = {
  free: 0,
  growth: 1,
  business_pro: 2,
};

export const PLAN_LABELS: Record<PlanTier, string> = {
  free: "Free",
  growth: "Growth",
  business_pro: "Business Pro",
};

/** Free-plan AI generations allowed per calendar month. */
export const FREE_AI_MONTHLY_LIMIT = 20;

export function normalizePlan(plan: string | null | undefined): PlanTier {
  if (plan === "growth" || plan === "business_pro") return plan;
  return "free";
}

export function isPlanActive(row: any): boolean {
  if (!row) return false;
  if (String(row.status || "").toLowerCase() !== "active") return false;
  if (!row.current_period_end) return true;
  return new Date(row.current_period_end).getTime() > Date.now();
}

/** Effective plan for a user, derived only from the webhook-written subscriptions row. */
export async function getUserPlan(userId: string): Promise<PlanTier> {
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("plan, status, current_period_end")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  if (!data || !isPlanActive(data)) return "free";
  return normalizePlan(data.plan);
}

export function hasPlanAtLeast(plan: PlanTier, minimum: PlanTier): boolean {
  return PLAN_RANK[plan] >= PLAN_RANK[minimum];
}

/**
 * Throws a 403 with an upgrade message when the user's plan is below the
 * required tier. Returns the user's effective plan otherwise.
 */
export async function requirePlan(userId: string, minimum: PlanTier): Promise<PlanTier> {
  const plan = await getUserPlan(userId);
  if (!hasPlanAtLeast(plan, minimum)) {
    const required = PLAN_LABELS[minimum];
    throw createError({
      statusCode: 403,
      statusMessage:
        minimum === "business_pro"
          ? `This feature requires the Business Pro plan ($15/month). Upgrade at /pricing to unlock it.`
          : `This feature requires the Growth plan ($10/month) or Business Pro. Upgrade at /pricing to unlock it.`,
    });
  }
  return plan;
}

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Counts one AI generation against the Free plan's monthly limit.
 * Paid plans are unlimited. Throws 403 once the Free limit is reached.
 * Returns the usage count after incrementing (null for paid plans).
 */
export async function consumeFreeAiUsage(userId: string, plan: PlanTier): Promise<number | null> {
  if (plan !== "free") return null;
  const supabase = getServiceClient();
  const month = currentMonthKey();

  const { data: row } = await supabase
    .from("ai_usage")
    .select("count, month")
    .eq("user_id", userId)
    .maybeSingle();

  const currentCount = row && row.month === month ? Number(row.count || 0) : 0;
  if (currentCount >= FREE_AI_MONTHLY_LIMIT) {
    throw createError({
      statusCode: 403,
      statusMessage: `You have used your Free plan's ${FREE_AI_MONTHLY_LIMIT} AI generations for this month. Upgrade to Growth ($10/month) for unlimited AI marketing assistance.`,
    });
  }

  const nextCount = currentCount + 1;
  const { error } = await supabase.from("ai_usage").upsert(
    {
      user_id: userId,
      month,
      count: nextCount,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) {
    throw createError({ statusCode: 500, statusMessage: `Database error: ${error.message}` });
  }
  return nextCount;
}
