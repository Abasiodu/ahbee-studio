# Ahbee AI platform upgrade

## Deployment and external setup

### Public websites

Deploy the existing Vercel/Nitro project. Published sites live at `/sites/<slug>` on the same origin that hosts the dashboard; the marketing domain in the legal pages is `ai.ahbeeagency.com`. No separate website service, DNS record, or subdomain is required for same-origin publishing. If a separate hostname is wanted later, attach it to the Vercel project, add the exact DNS record Vercel supplies, and update the share link and canonical URL to that hostname before announcing it. No separate hostname was configured or verified during this upgrade.

The public route returns HTML and metadata without a session or JavaScript. A draft save does not update the published snapshot. Unpublishing removes the page and stops issuing new public media URLs; previously issued public media URLs are valid for up to 60 seconds. Replacing or deleting an already-published media slot changes that file on the live website without another publish. Contact uses the configured email or WhatsApp link; it does not send form submissions from Ahbee AI.

### Paystack

Keep these dashboard-managed pages and URLs unchanged:

| Plan | Hosted checkout | Expected verified charge |
| --- | --- | --- |
| Growth | `https://paystack.shop/pay/0t29g2whbh` | $5 / NGN 7,500 |
| Business Pro | `https://paystack.shop/pay/1mubyrn-tr` | $10 / NGN 15,000 |

1. In Paystack Dashboard → **Payment Pages**, open both existing pages. Confirm that each is tied to its intended plan and that a real test-mode or controlled live payment returns the matching Paystack `PLN_…` code from transaction verification. The server does not activate subscriptions using the amount or browser-supplied metadata alone. If these pages do not return plan identifiers, confirm the supported configuration with Paystack while preserving their URLs before relying on automatic fulfilment.
2. In Paystack Dashboard → **Settings → Preferences → Payment channels**, enable any of Card, Bank Transfer, Bank Account, USSD, QR and Mobile Money that the dashboard offers and that you want to accept. Test both pages with eligible customers. Paystack controls which channels a hosted page actually displays by market, currency, and payment type; enabling a channel does not make it eligible for recurring billing.
3. In Paystack Dashboard → **Settings → API Keys & Webhooks**, set the webhook URL to `https://<deployed-app-host>/api/billing/paystack/webhook`. If the existing payment page has a redirect URL setting, use `https://<deployed-app-host>/api/billing/paystack/verify` and check that Paystack supplies the transaction reference. Verified signed webhooks also work without a browser return.
4. Ensure the Nitro runtime has server-only `PAYSTACK_SECRET_KEY`, `SUPABASE_SECRET_KEY` (new format; `SUPABASE_SERVICE_ROLE_KEY` remains supported during migration), and the existing Supabase project URL (`SUPABASE_URL` or the app’s existing Supabase URL configuration). If the known plan codes are not already mapped in `paystack_plan_codes`, set `PAYSTACK_GROWTH_PLAN_CODE` and `PAYSTACK_BUSINESS_PRO_PLAN_CODE` to the exact linked `PLN_…` codes. Do not expose secrets in `VITE_` variables. No new service or paid dependency is required.
5. Use a confirmed Ahbee AI account email at Paystack checkout. The application matches the email returned by verification against a single confirmed Supabase account. A successful but unmatched or unrecognised payment does not activate benefits and may require receipt reconciliation. No live or sandbox charge was submitted in the isolated tests.

### Administration, community and referrals

`info@ahbeeagency.com` already has an administrator role row in this Supabase project, but the account email was unconfirmed when inspected. Complete the existing Supabase email confirmation for that account before exercising channel administration, moderation, or issuing referral codes. No role was assigned from the frontend. The Referrals page includes the verified-admin platform summary and moderation queue; existing channel administration and membership controls are in the Chat Room.

Referral links use `/register?ref=CODE` (legacy `/auth/register?ref=CODE` links redirect automatically and keep the code). Attribution is captured at email account creation, not on account updates. Google sign-up is still available without a referral code. Referral history shows confirmation and matched verified Paystack billing status; it does not issue incentives.

## Additive Supabase changes

Schema changes were applied directly to the connected Supabase project using Dyad-managed SQL. No manual files were added to `supabase/migrations/`.

- **Websites:** added `website_projects.public_slug` (unique) and `published_snapshot`; installed public snapshot and scoped media-access functions. Created private `website-media` and `website-videos` Storage buckets. Storage policies restrict accepted object names to five image slots and two video slots per owned project, including direct upload requests. Bucket limits are 5 MB per image and 25 MB per video.
- **Billing:** added the `billing_history` provider/reference upsert index, the verified receipt lookup index, and a service-only RPC for confirmed email matching.
- **Community:** reused channels, members, approval requests, messages, profiles, discussions, reactions and notifications. Updated participant/room authorization, added posting controls and pin/announcement fields, and added notifications, transactional membership review, DM reply/reaction support and the private `chat-attachments` bucket. Added `direct_message_reactions`, `community_reports` and `community_restrictions` with RLS. Moderator access is to explicitly reported excerpts, not unrestricted DM history.
- **Referrals/admin:** added `referral_codes` and `referral_attributions` with RLS, signup-time validation and immutable attribution, summary/search functions, and a verified-admin overview. The signup trigger ignores registrations that do not supply a referral code.

## Verification and remaining checks

- TypeScript and the isolated Vercel/Nitro production build passed.
- Six isolated Playwright tests passed: invalid referral prefill and rejection, all six channels and mobile posting, discussion creation and comments, unsigned webhook and empty reference rejection, and both exact hosted checkout URLs. Checkout URLs were intercepted before a payment could occur.
- The website test uploaded five images, but the complete publish/republish/unpublish browser run did not pass within its retry limit. Recheck the live page on a fresh unauthenticated browser after deployment; then save an edit, confirm it is still private, republish, and unpublish. Independently try a direct sixth-image request and third-video request, and open a published MP4/WebM on mobile. The build and Storage policies were checked, but these are not a substitute for browser and upload tests.
- Still to verify with two accounts and the confirmed administrator: realtime cross-account delivery, private DM and attachment isolation, replies/reactions, user blocking, membership reviews, reports and restrictions. Also verify a valid, inactive, and self-referral registration and a referred account’s real paid conversion.
- Online/offline presence, channel archive/restore and per-channel unread counts are not implemented. Community actions are scoped to the community and do not suspend the whole SaaS account. Reports can mark that a file was attached, but the moderator queue does not open private attachment contents. Website uploads are lazy-loaded but not transcoded or resized. The platform overview is not a full user or payment administration console.

## Main source locations

- Website editor and media: `src/pages/website-builder.tsx`, `src/components/website/`, `src/lib/website-media.ts`; public rendering: `server/routes/sites/`, `server/utils/public-sites-client.ts`, `server/utils/published-website.tsx`.
- Payments: `src/pages/pricing.tsx`, `server/routes/api/billing/paystack/verify.get.ts`, `server/routes/api/billing/paystack/webhook.post.ts`, `server/utils/paystack-verified-payment.ts`.
- Community: `src/components/chat/`, `src/hooks/useChat.ts`, `src/hooks/useDirectMessages.ts`, `src/lib/chat.ts`.
- Referrals/admin: `src/pages/auth/register.tsx`, `src/hooks/useAuth.ts`, `src/pages/referrals.tsx`, `src/components/admin-platform-overview.tsx`. Navigation: `src/App.tsx`, `src/components/layout/sidebar.tsx`.
- Tests: `e2e-tests/platform-upgrade.spec.ts`, `e2e-tests/homepage-templates-ads.spec.ts`, `e2e-tests/fixtures/test-user.ts`.
