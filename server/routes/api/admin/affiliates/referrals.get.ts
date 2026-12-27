import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  const affiliateId = getQuery(event).affiliateId;
  if (typeof affiliateId !== "string" || !/^[0-9a-f-]{36}$/i.test(affiliateId)) throw createError({ statusCode: 400, statusMessage: "Choose a valid affiliate." });
  const [{ data: attributions, error: attributionError }, { data: ngnRewards, error: ngnError }, { data: currencyRewards, error: currencyError }] = await Promise.all([
    db.from("referral_attributions").select("referred_user_id,registered_at,code").eq("referrer_user_id", affiliateId).order("registered_at", { ascending: false }),
    db.from("referral_rewards").select("id,payment_reference,amount_kobo,status,review_reason,commission_basis_points,created_at").eq("referrer_user_id", affiliateId),
    db.from("wallet_currency_referral_rewards").select("id,payment_reference,currency,amount_minor,status,review_reason,commission_basis_points,created_at").eq("referrer_user_id", affiliateId),
  ]);
  if (attributionError || ngnError || currencyError) throw createError({ statusCode: 503, statusMessage: "Could not load affiliate referrals." });
  const referredIds = [...new Set((attributions || []).map((row: any) => row.referred_user_id))];
  if (!referredIds.length) return { referrals: [] };
  const [{ data: billing, error: billingError }, { data: subscriptions, error: subscriptionError }, { data: profiles, error: profileError }] = await Promise.all([
    db.from("billing_history").select("user_id,provider,provider_invoice_id,amount_cents,currency,status,description,issued_at,created_at").in("user_id", referredIds).eq("provider", "paystack").eq("status", "success").order("issued_at", { ascending: false }),
    db.from("subscriptions").select("user_id,plan,status,provider,current_period_end").in("user_id", referredIds),
    db.from("profiles").select("id,full_name,first_name,last_name,email").in("id", referredIds),
  ]);
  if (billingError || subscriptionError || profileError) throw createError({ statusCode: 503, statusMessage: "Could not load verified subscription history." });
  const users = new Map<string, any>();
  for (let start = 0; start < referredIds.length; start += 20) {
    const batch = await Promise.all(referredIds.slice(start, start + 20).map(async (id) => {
      const result = await db.auth.admin.getUserById(id);
      if (result.error) throw result.error;
      return result.data.user;
    }));
    for (const user of batch) if (user) users.set(user.id, user);
  }
  const profileById = new Map((profiles || []).map((row: any) => [row.id, row]));
  const subscriptionByUser = new Map((subscriptions || []).map((row: any) => [row.user_id, row]));
  const commissionByPayment = new Map<string, any>();
  for (const reward of [...(currencyRewards || []), ...(ngnRewards || [])]) if (!commissionByPayment.has(reward.payment_reference)) commissionByPayment.set(reward.payment_reference, reward);
  const billingByUser = new Map<string, any[]>();
  for (const payment of billing || []) {
    const rows = billingByUser.get(payment.user_id) || [];
    rows.push(payment);
    billingByUser.set(payment.user_id, rows);
  }
  const referrals = (attributions || []).map((attribution: any) => {
    const authUser = users.get(attribution.referred_user_id);
    const profile: any = profileById.get(attribution.referred_user_id);
    const identity = { name: profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || authUser?.user_metadata?.full_name || authUser?.user_metadata?.name || "Ahbee AI member", email: authUser?.email || profile?.email || "" };
    const subscription: any = subscriptionByUser.get(attribution.referred_user_id);
    const payments = (billingByUser.get(attribution.referred_user_id) || []).map((payment: any) => {
      const commission = commissionByPayment.get(payment.provider_invoice_id);
      const currency = String(payment.currency || "NGN").toUpperCase();
      const paymentMinor = Number(payment.amount_cents || 0) * 100;
      const commissionMinor = commission ? Number(commission.amount_kobo ?? commission.amount_minor ?? 0) : 0;
      return { reference: payment.provider_invoice_id, amountMinor: paymentMinor, currency, paymentDate: payment.issued_at || payment.created_at, plan: subscription?.plan || "—", commissionMinor, commissionCurrency: commission?.currency || "NGN", commissionStatus: commission?.status || "not_recorded", commissionReason: commission?.review_reason || "" };
    });
    return { referredUserId: attribution.referred_user_id, ...identity, registeredAt: attribution.registered_at, plan: subscription?.plan || "—", payments };
  });
  return { referrals };
});
