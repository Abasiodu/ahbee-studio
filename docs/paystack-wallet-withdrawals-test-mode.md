# Paystack wallet withdrawals: Test Mode checklist

No payout should be tested with a live secret key. Use Paystack Test Mode and a dedicated test account only; never send a real transfer as part of validation.

## Before testing

1. Set the Nitro server-only `PAYSTACK_SECRET_KEY` (or `NITRO_PAYSTACK_SECRET_KEY`) to a Paystack **test secret key** (`sk_test_…`). Do not put it in any `VITE_` variable, client code, Supabase browser configuration, or logs. The wallet admin **Check Paystack** diagnostic reports the detected key mode, available provider balances, and whether the read-only Transfers API can be accessed.
2. In Paystack Dashboard, verify the business/account is eligible for Transfers, complete any required business verification, and confirm the test account's transfer authorization settings. The bank/payment collection channels are not transfer eligibility.
3. Configure the deployed test webhook URL as `/api/billing/paystack/webhook`. Keep the Paystack signing secret server-side. Confirm Paystack's test transfer events reach this route and have a valid `x-paystack-signature`.
4. Ensure withdrawals are enabled only for the test run. Record their current settings first. No transfer is created by the diagnostics endpoint.

## Test sequence

1. Sign in as a Nigerian test user, set/unlock the wallet PIN, and open Wallet → Payouts.
2. Confirm the bank list comes from Paystack `/bank?country=nigeria&currency=NGN`, search for an available institution, enter a valid test account, and verify the returned account name through `/bank/resolve`.
3. Confirm the name, save the account, and verify that only the Paystack recipient code, bank/name, and last four digits are stored by Ahbee. Confirm adding, selecting, and removing the saved test recipient requires the wallet PIN.
4. Credit approved test referral earnings using the existing test workflow, submit a withdrawal above the configured minimum, and confirm the displayed fee and net amount. Confirm a wrong PIN, unsupported country, insufficient balance, and below-minimum amount are rejected without creating a payout.
5. Have an authorized admin approve the request, then explicitly start the transfer. If Paystack requests OTP, enter the test OTP in the in-flight payout panel. Do not click through a live-mode warning or use a live secret.
6. Confirm the withdrawal remains reserved through `processing`/`pending`, becomes `success` only from a verified signed Paystack event, and that verified `failed`/`reversed` events restore the reserved amount exactly once. Replay an event and confirm it is idempotent.
7. Simulate a definitive Paystack 4xx rejection in Test Mode and verify the explicit error, audited restoration, and `failed` state. For a timeout/5xx, confirm funds stay reserved and the UI warns admins to reconcile Paystack before retrying.

## Current blockers / evidence limits

The connected project lists a Paystack secret entry, but its value and whether it is a **test** or **live** credential are intentionally not accessible to this code review. There is no authorization to initiate a transfer. Consequently, no Paystack bank lookup, transfer, OTP, webhook delivery, or Test Mode end-to-end test was executed here. Use the admin read-only diagnostic and complete the checklist with a test account before enabling withdrawals in production. Transfer eligibility/business approval and OTP configuration must be confirmed in the Paystack Dashboard; an API key alone cannot prove them.
