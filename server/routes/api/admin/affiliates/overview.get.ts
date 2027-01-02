import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireVerifiedWalletAdmin } from "../../../../utils/wallet-security";

async function readAll(queryForPage: (from: number, to: number) => any) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await queryForPage(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

export default defineHandler(async (event) => {
  const { db } = await requireVerifiedWalletAdmin(event);
  try {
    const [applications, codes, attributions, ngnRewards, currencyRewards, withdrawals, settings, appSettings] = await Promise.all([
      readAll((from, to) => db.from("affiliate_applications").select("id,user_id,status,applied_at,reviewed_at,decision_reason").order("applied_at", { ascending: false }).range(from, to)),
      readAll((from, to) => db.from("referral_codes").select("code,owner_id,owner_email,active,created_at,label").order("active", { ascending: false }).order("created_at", { ascending: false }).range(from, to)),
      readAll((from, to) => db.from("referral_attributions").select("referred_user_id,referrer_user_id,code,registered_at").order("registered_at", { ascending: false }).range(from, to)),
      readAll((from, to) => db.from("referral_rewards").select("id,payment_reference,referrer_user_id,referred_user_id,commission_basis_points,recurring_charge,amount_kobo,available_kobo,transferred_kobo,reversed_kobo,debt_recovery_kobo,status,review_reason,reviewed_at,created_at").order("created_at", { ascending: false }).range(from, to)),
      readAll((from, to) => db.from("wallet_currency_referral_rewards").select("id,payment_reference,referrer_user_id,referred_user_id,currency,commission_basis_points,recurring_charge,amount_minor,available_minor,transferred_minor,reversed_minor,debt_recovery_minor,status,review_reason,reviewed_at,created_at").order("created_at", { ascending: false }).range(from, to)),
      readAll((from, to) => db.from("wallet_withdrawals").select("id,user_id,reference,requested_kobo,fee_kobo,net_kobo,bank_name,account_name,account_last4,status,transfer_reference,created_at,reviewed_at").order("created_at", { ascending: false }).range(from, to)),
      db.from("wallet_referral_settings").select("commission_basis_points,recurring_commissions_enabled").eq("singleton", true).single(),
      db.from("affiliate_application_settings").select("reapply_after_days").eq("singleton", true).single(),
    ]);
    if (settings.error || appSettings.error) throw settings.error || appSettings.error;
    const ids = [...new Set([...applications.map((row: any) => row.user_id), ...codes.map((row: any) => row.owner_id), ...attributions.map((row: any) => row.referred_user_id), ...withdrawals.map((row: any) => row.user_id)])];
    const profiles = ids.length ? await readAll((from, to) => db.from("profiles").select("id,full_name,first_name,last_name,email").in("id", ids).range(from, to)) : [];
    const profileById = new Map(profiles.map((row: any) => [row.id, row]));
    const authUsers = new Map<string, any>();
    for (let start = 0; start < ids.length; start += 20) {
      const batch = await Promise.all(ids.slice(start, start + 20).map(async (id) => {
        const result = await db.auth.admin.getUserById(id);
        if (result.error) throw result.error;
        return result.data.user;
      }));
      for (const user of batch) if (user) authUsers.set(user.id, user);
    }
    const referredIds = [...new Set(attributions.map((row: any) => row.referred_user_id))];
    const [billing, subscriptions, pins, wallets] = await Promise.all([
      referredIds.length ? readAll((from, to) => db.from("billing_history").select("user_id,provider,provider_invoice_id,amount_cents,currency,status,issued_at,created_at").in("user_id", referredIds).eq("status", "success").range(from, to)) : [],
      referredIds.length ? readAll((from, to) => db.from("subscriptions").select("user_id,plan,status,provider,current_period_end").in("user_id", referredIds).range(from, to)) : [],
      ids.length ? readAll((from, to) => db.from("wallet_pin_credentials").select("user_id").in("user_id", ids).range(from, to)) : [],
      ids.length ? readAll((from, to) => db.from("wallets").select("user_id,withdrawable_balance_kobo").in("user_id", ids).range(from, to)) : [],
    ]);
    const latestApplication = new Map<string, any>();
    for (const application of [...applications].reverse()) latestApplication.set(application.user_id, application);
    const codeByOwner = new Map<string, any>();
    for (const code of codes) if (!codeByOwner.has(code.owner_id)) codeByOwner.set(code.owner_id, code);
    const names = new Map<string, { name: string; email: string; country: string | null; registeredAt: string | null }>();
    for (const id of ids) {
      const user = authUsers.get(id);
      const profile: any = profileById.get(id);
      const metadata = user?.user_metadata || {};
      names.set(id, {
        name: profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || metadata.full_name || metadata.name || "Ahbee AI member",
        email: user?.email || profile?.email || "",
        country: metadata.country_name || metadata.country || metadata.country_code || null,
        registeredAt: user?.created_at || null,
      });
    }
    const referralByOwner = new Map<string, any[]>();
    const attributionByReferred = new Map<string, any>();
    for (const attribution of attributions) {
      const list = referralByOwner.get(attribution.referrer_user_id) || [];
      list.push(attribution); referralByOwner.set(attribution.referrer_user_id, list);
      attributionByReferred.set(attribution.referred_user_id, attribution);
    }
    const billingByReferred = new Map<string, any[]>();
    for (const bill of billing) {
      if (bill.provider !== "paystack" || bill.status !== "success") continue;
      const list = billingByReferred.get(bill.user_id) || [];
      list.push(bill); billingByReferred.set(bill.user_id, list);
    }
    const subscriptionByUser = new Map(subscriptions.map((row: any) => [row.user_id, row]));
    const walletAvailable = new Map(wallets.map((row: any) => [row.user_id, Number(row.withdrawable_balance_kobo || 0)]));
    const ngnByOwner = new Map<string, { total: number; pending: number; available: number }>();
    const usdByOwner = new Map<string, { total: number; pending: number; available: number }>();
    const ngnReferences = new Set(ngnRewards.map((reward: any) => reward.payment_reference));
    for (const reward of ngnRewards) {
      const value = ngnByOwner.get(reward.referrer_user_id) || { total: 0, pending: 0, available: 0 };
      const net = Math.max(0, Number(reward.amount_kobo) - Number(reward.reversed_kobo) - Number(reward.debt_recovery_kobo));
      if (reward.status !== "rejected") value.total += net;
      if (reward.status === "pending") value.pending += net;
      value.available += Number(reward.available_kobo || 0);
      ngnByOwner.set(reward.referrer_user_id, value);
    }
    for (const reward of currencyRewards.filter((row: any) => row.currency === "USD" || (row.currency === "NGN" && !ngnReferences.has(row.payment_reference)))) {
      const target = reward.currency === "USD" ? usdByOwner : ngnByOwner;
      const value = target.get(reward.referrer_user_id) || { total: 0, pending: 0, available: 0 };
      const net = Math.max(0, Number(reward.amount_minor) - Number(reward.reversed_minor) - Number(reward.debt_recovery_minor));
      if (reward.status !== "rejected") value.total += net;
      if (reward.status === "pending") value.pending += net;
      value.available += Number(reward.available_minor || 0);
      target.set(reward.referrer_user_id, value);
    }
    const pinOwners = new Set(pins.map((row: any) => row.user_id));
    const allAffiliateIds = [...new Set([...latestApplication.keys(), ...codeByOwner.keys()])];
    const affiliates = allAffiliateIds.map((id) => {
      const app = latestApplication.get(id);
      const code = codeByOwner.get(id);
      const state = app?.status || (code?.active ? "approved" : "suspended");
      const referrals = referralByOwner.get(id) || [];
      const paidUsers = new Set(referrals.filter((ref: any) => (billingByReferred.get(ref.referred_user_id) || []).length).map((ref: any) => ref.referred_user_id));
      const revenue = { NGN: 0, USD: 0 };
      for (const ref of referrals) for (const bill of billingByReferred.get(ref.referred_user_id) || []) {
        const currency = String(bill.currency || "NGN").toUpperCase();
        if (currency === "NGN" || currency === "USD") revenue[currency as "NGN" | "USD"] += Number(bill.amount_cents || 0) * 100;
      }
      const ngn = ngnByOwner.get(id) || { total: 0, pending: 0, available: 0 };
      const usd = usdByOwner.get(id) || { total: 0, pending: 0, available: 0 };
      const person = names.get(id)!;
      return { userId: id, name: person.name, email: person.email, country: person.country, registeredAt: person.registeredAt, applicationStatus: state, code: code?.code || null, codeActive: !!code?.active, walletActivated: pinOwners.has(id), referrals: referrals.length, paidReferrals: paidUsers.size, subscriptionRevenue: revenue, commissionRate: Number(settings.data.commission_basis_points) / 100, earnings: { NGN: ngn.total, USD: usd.total }, pendingCommissions: { NGN: ngn.pending, USD: usd.pending }, availableEarnings: { NGN: ngn.available + Number(walletAvailable.get(id) || 0), USD: usd.available }, withdrawalTotal: { NGN: withdrawals.filter((row: any) => row.user_id === id && ["paid", "success"].includes(row.status)).reduce((sum: number, row: any) => sum + Number(row.requested_kobo), 0), USD: 0 } };
    });
    const person = (id: string) => names.get(id) || { name: "Ahbee AI member", email: "", country: null, registeredAt: null };
    const applicationRows = applications.map((application: any) => ({ ...application, ...person(application.user_id) }));
    const commissionRows = [
      ...ngnRewards.map((reward: any) => {
        const payment = (billingByReferred.get(reward.referred_user_id) || []).find((bill: any) => bill.provider_invoice_id === reward.payment_reference);
        return { id: reward.id, source: "ngn", paymentReference: reward.payment_reference, affiliateId: reward.referrer_user_id, affiliate: person(reward.referrer_user_id), referredId: reward.referred_user_id, referred: person(reward.referred_user_id), plan: (subscriptionByUser.get(reward.referred_user_id) as any)?.plan || "—", paymentAmountMinor: payment ? Number(payment.amount_cents || 0) * 100 : 0, paymentDate: payment?.issued_at || payment?.created_at || reward.created_at, currency: "NGN", amountMinor: Number(reward.amount_kobo), availableMinor: Number(reward.available_kobo), status: reward.status, rate: Number(reward.commission_basis_points) / 100, recurring: reward.recurring_charge, reason: reward.review_reason, createdAt: reward.created_at, reviewedAt: reward.reviewed_at };
      }),
      ...currencyRewards.filter((reward: any) => reward.currency === "USD" || (reward.currency === "NGN" && !ngnReferences.has(reward.payment_reference))).map((reward: any) => {
        const payment = (billingByReferred.get(reward.referred_user_id) || []).find((bill: any) => bill.provider_invoice_id === reward.payment_reference);
        return { id: reward.id, source: "currency", paymentReference: reward.payment_reference, affiliateId: reward.referrer_user_id, affiliate: person(reward.referrer_user_id), referredId: reward.referred_user_id, referred: person(reward.referred_user_id), plan: (subscriptionByUser.get(reward.referred_user_id) as any)?.plan || "—", paymentAmountMinor: payment ? Number(payment.amount_cents || 0) * 100 : 0, paymentDate: payment?.issued_at || payment?.created_at || reward.created_at, currency: reward.currency, amountMinor: Number(reward.amount_minor), availableMinor: Number(reward.available_minor), status: reward.status, rate: Number(reward.commission_basis_points) / 100, recurring: reward.recurring_charge, reason: reward.review_reason, createdAt: reward.created_at, reviewedAt: reward.reviewed_at };
      }),
    ];
    const payoutRows = withdrawals.map((withdrawal: any) => ({ ...withdrawal, currency: "NGN", affiliate: person(withdrawal.user_id) }));
    const payingReferralCount = new Set([...billingByReferred.keys()].filter((id) => attributionByReferred.has(id))).size;
    const activeCount = affiliates.filter((row) => row.applicationStatus === "approved" && row.codeActive).length;
    const registeredCount = affiliates.filter((row) => ["approved", "suspended"].includes(row.applicationStatus)).length;
    const totalCommissions = { NGN: [...ngnByOwner.values()].reduce((sum, row) => sum + row.total, 0), USD: [...usdByOwner.values()].reduce((sum, row) => sum + row.total, 0) };
    const pendingCommissions = { NGN: [...ngnByOwner.values()].reduce((sum, row) => sum + row.pending, 0), USD: [...usdByOwner.values()].reduce((sum, row) => sum + row.pending, 0) };
    const availableEarnings = { NGN: [...ngnByOwner.values()].reduce((sum, row) => sum + row.available, 0) + wallets.reduce((sum: number, row: any) => sum + Number(row.withdrawable_balance_kobo || 0), 0), USD: [...usdByOwner.values()].reduce((sum, row) => sum + row.available, 0) };
    return {
      stats: { totalAffiliates: registeredCount, activeAffiliates: activeCount, inactiveAffiliates: Math.max(0, registeredCount - activeCount), activatedWallets: pinOwners.size, totalReferrals: attributions.length, successfulPaidReferrals: payingReferralCount, totalCommissions, pendingCommissions, availableEarnings, pendingWithdrawals: payoutRows.filter((row: any) => row.status === "requested").length, pendingWithdrawalAmount: { NGN: payoutRows.filter((row: any) => row.status === "requested").reduce((sum: number, row: any) => sum + Number(row.requested_kobo), 0), USD: 0 }, completedPayouts: payoutRows.filter((row: any) => ["paid", "success"].includes(row.status)).length, completedPayoutAmount: { NGN: payoutRows.filter((row: any) => ["paid", "success"].includes(row.status)).reduce((sum: number, row: any) => sum + Number(row.requested_kobo), 0), USD: 0 } },
      affiliates, applications: applicationRows, commissions: commissionRows, payouts: payoutRows,
      settings: { commissionBasisPoints: Number(settings.data.commission_basis_points), recurringCommissionsEnabled: settings.data.recurring_commissions_enabled, reapplyAfterDays: Number(appSettings.data.reapply_after_days) },
    };
  } catch {
    throw createError({ statusCode: 503, statusMessage: "Could not load affiliate management data." });
  }
});
