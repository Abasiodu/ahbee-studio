import { createError } from "nitro/h3";
import { getServiceClient, hasServiceRoleKey } from "./integrations";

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
export const FREE_AI_MONTHLY_LIMIT = 50;

export function normalizePlan(plan: string | null | undefined): PlanTier {
  if (plan === "growth" || plan === "business_pro") return plan;
  return "free";
}

export function isPlanActive(row: any): boolean {
  if (!row) return false;
  const status = String(row.status || "").toLowerCase();
  // past_due keeps access until the paid period ends (Paddle retries the
  // renewal payment); after that the effective plan falls back to Free.
  if (status !== "active" && status !== "past_due") return false;
  if (!row.current_period_end) return status === "active";
  return new Date(row.current_period_end).getTime() > Date.now();
}

/**
 * Temporary administrator testing mode (server-side only).
 * Admins are listed in the service-role-only `admin_users` table — regular
 * users cannot read or modify it, so nobody can self-promote. To disable
 * testing mode, delete the row from `admin_users`; no code change needed.
 */
export async function isAdminUser(userId: string, client?: any): Promise<boolean> {
  try {
    const supabase = client || getServiceClient();
    const { data } = await supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    return Boolean(data?.user_id);
  } catch {
    return false;
  }
}

/** Effective plan for a user, derived only from the webhook-written subscriptions row. */
export async function getUserPlan(userId: string, client?: any): Promise<PlanTier> {
  if (await isAdminUser(userId, client)) return "business_pro";
  try {
    const supabase = client || getServiceClient();
    const { data, error } = await supabase
      .from("subscriptions")
      .select("plan, status, current_period_end")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("[getUserPlan] subscriptions lookup failed:", error.message);
      return "free";
    }
    if (!data || !isPlanActive(data)) return "free";
    return normalizePlan(data.plan);
  } catch (err: any) {
    console.error("[getUserPlan] failed:", err?.message || String(err));
    return "free";
  }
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

/**
 * Friendly message shown when a Free user runs out of AI generations —
 * and, by design, also when the AI provider fails for a Free user, so
 * provider errors (Gemini quota, model, key problems) never reach users.
 * The real provider error is logged server-side only.
 */
export function freeAiLimitMessage(): string {
  return `Your free AI generations have been used up for this month (${FREE_AI_MONTHLY_LIMIT} included on the Free plan). Upgrade to Growth ($10/month) for unlimited AI usage.`;
}

/** Generic AI failure message for paid users (provider details stay in server logs). */
export function aiUnavailableMessage(): string {
  return "The AI service is busy right now. Please try again in a moment.";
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
export async function consumeFreeAiUsage(
  userId: string,
  plan: PlanTier,
  client?: any
): Promise<number | null> {
  if (await isAdminUser(userId, client)) return null;
  if (plan !== "free") return null;
  try {
    const supabase = client || getServiceClient();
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
        statusMessage: freeAiLimitMessage(),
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
      console.error("[consumeFreeAiUsage] upsert failed:", error.message);
      return null;
    }
    return nextCount;
  } catch (err: any) {
    if (err?.statusCode === 403) throw err;
    console.error("[consumeFreeAiUsage] failed:", err?.message || String(err));
    return null;
  }
}
