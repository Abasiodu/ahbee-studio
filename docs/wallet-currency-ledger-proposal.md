# Wallet currency ledger migration proposal

Status: awaiting approval; no database changes are applied by this proposal.

## Goals

- Preserve every existing wallet balance, referral reward, transaction, payout, and audit row as NGN. Do not backfill or relabel a legacy balance as USD.
- Support independent NGN and USD balances for each user, in integer minor units (kobo/cents), with a currency code on every new ledger transaction and referral reward.
- Use verified subscription settlement currency as the source currency for referral commission calculations.
- Keep currency operations atomic, idempotent, and PIN-gated through the existing server API. Existing Paystack checkout, NGN plan amounts, and Nigerian transfers remain NGN.
- Keep conversion outside ordinary writes. Any later approved conversion must create a separately auditable transaction with source amount/currency, destination amount/currency, rate, rate source, approval, timestamp, and unique reference.

## Proposed additive database work

1. Add a currency-aware balance table keyed by `(user_id, currency)` with separate purchased and referral/withdrawable minor-unit balances, nonnegative checks, and RLS. Preserve current `wallets` rows as the legacy NGN ledger; create USD rows only when USD value is actually credited. Grant only service-role access to balance writes and retain user-scoped reads.
2. Add currency fields to new wallet transaction and referral records, defaulting existing rows to NGN. Add a unique idempotency reference per currency operation and checks limiting supported currencies to NGN and USD. Existing amount columns continue to mean minor units of the recorded currency; do not reinterpret old values.
3. Add currency-aware atomic RPCs for verified funding, subscription debit, referral reward creation/approval/transfer, reversal, and wallet balance reads. Each RPC locks the applicable user+currency balance and validates payment currency against the ledger currency. Existing NGN RPC entry points remain available during rollout.
4. Update payment/referral reconciliation paths to pass currency from the verified provider event and compute commission from that event's actual minor-unit amount. NGN Paystack webhooks continue to create NGN rewards. USD rewards are not created until a verified USD-settlement source exists.
5. Keep withdrawal RPCs NGN-only while only Nigerian Paystack destinations are supported. International referral balance remains usable for same-currency subscriptions and otherwise remains intact.

## Rollout and validation

- Apply schema/RPC changes only after explicit approval.
- Deploy additive readers/writers in compatibility order; reconcile NGN legacy balance totals before any cutover. No legacy balances move automatically.
- Test a verified NGN funding, NGN referral reward, transfer, subscription debit, refund/reversal, and payout reservation in a test environment. Test equivalent USD funding/payment and referral paths only when an approved USD settlement source and test credentials exist.
- Compare ledger totals before/after tests; verify duplicate event idempotency, currency mismatch rejection, PIN enforcement, RLS, and existing financial history.

## Blocking decision

Wallet funding is initiated in the user's native wallet currency and credited only after Paystack verification confirms the exact currency, amount, reference, and user. USD subscription billing records and commissions are stored as USD minor units when verified USD Paystack plan payments are received. Paystack must support USD checkout for the account and customer; no exchange rate or implicit conversion is used.
