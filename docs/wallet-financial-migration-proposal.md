# Ahbee AI wallet financial implementation

**Status: database and application implementation complete; end-to-end validation pending.** Database work was applied incrementally as separate SQL operations after approval. It was not one all-or-nothing transaction. This document supersedes the original review-only draft; do not replay that draft as a migration.

Recovery checkpoint before these changes: `1edcced4d045e04548a68101fbd166c225b3f035`.

## Preserved behavior and balances

- Existing purchased wallet funds remain in `wallets.balance_kobo`; referral earnings use a separate `withdrawable_balance_kobo` and withdrawals debit only that separate balance.
- Existing wallet funding and wallet-paid subscriptions remain available. Normal subscription payments do not require a wallet PIN.
- Historical referral rewards are not backfilled. Only future verified Paystack subscription payments can create rewards.
- Existing unrelated billing, subscription, and AI features were not intentionally changed.

## Database state

- `wallets.withdrawable_balance_kobo` is additive, nonnegative, and excluded from authenticated column-level SELECT grants.
- Wallet transactions retain existing kinds/statuses and include referral transfers and withdrawals.
- Server-only, RLS-enabled tables hold PIN verifiers, short-lived unlock-session hashes, referral settings/rewards, bank-recipient tokens, withdrawal requests, Paystack transfer webhook events, referral reversals, reconciliation cases, financial audit events, and atomic per-user rate-limit counters.
- New tables have client-role privileges revoked. Service-role-only routines handle PIN lockouts, unlock sessions, referrals, balances, withdrawal reservations/reviews, webhook events, settings, and reconciliation. The audited wallet routines are executable only by `service_role`.
- Admin-only changes are checked against the confirmed `info@ahbeeagency.com` administrator in `admin_users`.
- Withdrawal availability is seeded disabled; the initial minimum is ₦1,000. Referral commission is seeded at 10%, with recurring commissions enabled. No historical commission backfill has run.
- The one-shot `wallet_mark_transfer_started` routine was tightened so an already-processing payout cannot be automatically started a second time. Withdrawal retries also validate both requested amount and recipient against their idempotency key.

## Application behavior implemented

- PINs are processed server-side using scrypt with a random salt; plaintext PINs are not stored. Five failed attempts lock PIN actions for 15 minutes. Wallet unlock cookies are HTTP-only, same-site strict, scoped to wallet APIs, and expire after ten minutes. PIN reset requires Supabase password reauthentication.
- Authenticated Nitro routes provide wallet summary/history, Nigerian bank verification through Paystack, recipient management, referral-fund transfers, and withdrawal requests. Bank account numbers are not stored; saved records keep Paystack's recipient code and the last four digits. Financial mutations have server-side rate limits.
- Paystack-verified successful subscription payments create one pending referral reward per unique payment reference. Webhook paths cover transfer events, disputes, and refunds; transfer payouts require verified-admin review, an explicit payout action, and a signed Paystack webhook for final status.
- The wallet UI includes separate balances, date/type-filtered activity, referral metrics, payout setup, PIN/security controls, and verified-admin settings, review, dispute, and reconciliation panels.

## Rollout and verification notes

- Withdrawals remain off until a verified administrator explicitly enables them. No payout was initiated as part of this work.
- Confirm Paystack test-mode bank resolution, recipient creation, transfer event payloads/signatures, refunds, dispute resolution, and recurring subscription charge paths before enabling real withdrawals.
- Audit existing schema/function grants and RLS before any additional database changes. Keep service-role credentials server-side. Do not expose direct client writes to wallet, PIN, recipient, reward, or withdrawal tables.
- No migration file was created. The connected database was changed directly using SQL; no production deployment, real-money payout, or GitHub sync was performed.
- A production build/typecheck and Paystack test-mode walkthrough have not been run in this environment.

## Financial test cases

1. Concurrent or duplicate verified charge events create at most one reward per payment reference.
2. A pending reward is not spendable; approval updates available earnings, while rejection leaves balances unchanged.
3. Referral transfer is atomic and idempotent; a referral dispute blocks transfers and new withdrawal requests until resolution.
4. Withdrawal requests reserve only withdrawable funds, enforce minimum/fee settings, and are idempotent per user key and recipient.
5. Admin rejection restores funds exactly once; verified Paystack failed/reversed events restore a reservation once; stale and duplicate events do not change balances.
6. Refunds and lost disputes reverse only the related reward liability; unpaid shortfalls are tracked and later recovered or explicitly written off with an audited admin note.
7. PIN attempts, unlock expiry, account-password reset, and action rate limits behave correctly under repeated and concurrent requests.
8. Authenticated clients cannot read PIN/session/audit data, recipient codes, reconciliation rows, or `withdrawable_balance_kobo` directly.

## Operational caution

The database and application code are implemented, but full application and Paystack test-mode behavior remain unvalidated end-to-end. Keep withdrawals disabled until those checks pass.
