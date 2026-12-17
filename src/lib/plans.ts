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

export const PLAN_PRICES: Record<PlanTier, string> = {
  free: "$0",
  growth: "$5",
  business_pro: "$10",
};

/** NGN display prices for Paystack checkout. */
export const PLAN_PRICES_NGN: Record<PlanTier, string> = {
  free: "₦0",
  growth: "₦7,500",
  business_pro: "₦15,000",
};

/** Free-plan AI generations allowed per calendar month (enforced server-side). */
export const FREE_AI_MONTHLY_LIMIT = 50;

export type FeatureKey =
  | "website_builder"
  | "ai_usage"
  | "email_marketing"
  | "integrations"
  | "connected_accounts"
  | "unified_dashboard"
  | "ai_assistant"
  | "seo_audits"
  | "website_visibility"
  | "seo_recommendations"
  | "brand_spotlight"
  | "community_chat"
  | "referrals";

// TEMPORARY (pre-launch testing): email_marketing, integrations, seo_audits,
// website_visibility, seo_recommendations and brand_spotlight are unlocked
// for every plan. Restore the original minimums (growth / business_pro)
// before launch — see PLAN_FEATURES below for the intended tiers.
export const FEATURE_MIN_PLAN: Record<FeatureKey, PlanTier> = {
  website_builder: "free",
  ai_usage: "free",
  ai_assistant: "free",
  unified_dashboard: "free",
  connected_accounts: "free",
  email_marketing: "free",
  integrations: "free",
  seo_audits: "free",
  website_visibility: "free",
  seo_recommendations: "free",
  brand_spotlight: "free",
  community_chat: "growth",
  referrals: "growth",
};

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  website_builder: "Basic website builder",
  ai_usage: "Limited AI usage",
  ai_assistant: "AI assistant",
  unified_dashboard: "Dashboard",
  connected_accounts: "Clients",
  email_marketing: "Premium email marketing",
  integrations: "Marketing integrations",
  seo_audits: "SEO audits",
  website_visibility: "Website visibility analysis",
  seo_recommendations: "SEO improvement recommendations",
  brand_spotlight: "Ahbee advertising opportunities",
  community_chat: "Community chat room",
  referrals: "Make money with Ahbee AI referrals",
};

/** Exact plan feature lists shown on the pricing page. */
export const PLAN_FEATURES: Record<PlanTier, string[]> = {
  free: [
    "Basic website builder",
    "Limited AI usage",
    "AI assistant",
    "Dashboard",
    "Clients",
    "Reports",
  ],
  growth: [
    "Premium email marketing",
    "Marketing integrations",
    "Community chat room",
    "Referral program: make money with Ahbee AI",
  ],
  business_pro: [
    "Everything in Growth",
    "SEO audits",
    "Website visibility analysis",
    "SEO improvement recommendations",
    "Ahbee advertising opportunities",
  ],
};

export function normalizePlan(plan: string | null | undefined): PlanTier {
  if (plan === "growth" || plan === "business_pro") return plan;
  return "free";
}

export function hasPlanAtLeast(plan: PlanTier, minimum: PlanTier): boolean {
  return PLAN_RANK[plan] >= PLAN_RANK[minimum];
}

export function hasFeature(plan: PlanTier, feature: FeatureKey): boolean {
  return hasPlanAtLeast(plan, FEATURE_MIN_PLAN[feature]);
}

export function requiredPlanForFeature(feature: FeatureKey): PlanTier {
  return FEATURE_MIN_PLAN[feature];
}
