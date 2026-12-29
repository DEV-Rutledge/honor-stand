# Handoff: Honor Stand pay at the stand

This note is for the Claude engineering team. The repo is public: no keys, real business names, client details, or pricing.

## What this is

Honor Stand v1 let buyers scan a stand, tap items, and pay through Venmo, Cash App, PayPal, Square, or cash. The owner checked payments off by hand.

This change adds **pay at the stand**: one-step card/wallet checkout on the farmer's own Stripe account, automatic Received for card payments, and a daily tally.

- Product spec: GitHub issue #2, also attached during the build as `SPEC-pay-at-stand.md`
- v1 spec: `.factory/spec.md`
- Free Products source path named in the task: `/workspace/free-products/honor-stand/SPEC-pay-at-stand.md` (that folder was not present in this workspace; issue #2 and the uploaded spec were used)
- PR: https://github.com/DEV-Rutledge/honor-stand/pull/3 (draft, open, against `main`). **Do not merge or deploy without Ryan's yes.**

## What was built, by slice

1. **Migration and Stripe foundation.** Additive migration `002_pay_at_stand`. Server-only Stripe client. Card features stay hidden when test keys are missing. `scripts/migrate.ts` now exists for `npm run db:migrate`.
2. **Owner Connect.** `/manage/payments` has one **Connect Stripe** button, Stripe-hosted Account Links, status, **Finish setting up Stripe**, card on/off toggle, and **Disconnect Stripe**. Disconnect does not delete anything in Stripe.
3. **Buyer one-step pay.** If card is ready and the total is at least $0.50, the cart bar primary button is **Pay $X** and goes straight to hosted Checkout on the connected account. **I'll pay another way** keeps the v1 invoice page.
4. **Webhook and return check.** `POST /api/stripe/webhook` verifies `Stripe-Signature` on the raw body. Paid sessions mark the invoice Received. The return page can confirm if the webhook is late. Confirmation is idempotent and never touches stock.
5. **Saved card.** Stripe Link stays on in Checkout. Optional **Save my card for next time** creates a Customer on that stand's connected account and a hashed buyer cookie. A saved card never crosses stands.
6. **Daily tally.** `/manage` shows Expected, Received, Short, waiting/unclaimed/not received, item match, flags, and an end-of-day count for tracked stock. CSV adds `confirmed_by` and `paid_amount`.
7. **Docs and evidence.** README setup (env var names only), `.env.example`, screenshots, this handoff.

## Key decisions

- **Connect Standard + Account Links.** Farmers get the full Stripe Dashboard. Spec prefers Account Links over OAuth for new platforms. If `type=standard` is rejected, the client falls back to the Standard-equivalent controller (full Dashboard, fees and losses on Stripe).
- **Direct charges only.** Checkout Sessions are created with the `Stripe-Account` header. No `application_fee_amount`, no destination charges, no transfers. Honor Stand is never merchant of record and takes no platform fee.
- **Test mode only.** Live keys (`sk_live_`, `rk_live_`) are refused. Live-mode webhook events are recorded and ignored.
- **Hosted Checkout (redirect),** so Apple Pay / Google Pay need no per-farmer domain registration.
- **Agreed defaults (relayed from Ryan, Dec 28),** all in `src/lib/pay-defaults.ts` and optional env overrides:
  1. Link plus optional **Save my card** (`PAY_SAVE_CARD`, default on)
  2. Checkout sessions expire after 30 minutes (`PAY_CHECKOUT_EXPIRES_MINUTES`, default 30)
  3. A Stripe-confirmed payment overrides an earlier owner **Not received** (`PAY_STRIPE_OVERRIDES_NOT_RECEIVED`, default on)
  4. A farmer can turn card payments off while staying connected (`PAY_CARD_TOGGLE`, default on)
- **No Stripe env = v1.** Stands that never connect Stripe still use Checkout → invoice → Venmo/cash.

## Buyer tap count (card path)

After the stand QR is already open:

1. Tap items (or scan labels)
2. Tap **Pay $X**
3. Confirm on Stripe Checkout (Apple Pay / Google Pay when the phone offers them; otherwise card, Link, or a saved card)

That is **one Honor Stand pay tap** after the cart is built. Wallets appear on Stripe's page, not as a second choice on the stand.

## Spec deviations / calls

- Added `stand_stripe.card_offered` so the agreed card toggle can hide checkout without disconnecting.
- Shortfall copy: current short is Expected − Received. "If waiting payments don't arrive" uses that same current shortfall. "If they do" uses Expected − Received − Waiting. The issue formula for the waiting-don't-arrive line was Expected − Received − Waiting, which is the best case, not the worst case.
- Onboarding is Account Links, not OAuth, so there is no OAuth redirect URI.
- `NEXT_PUBLIC_APP_URL` is optional; return URLs use the request origin.
- CI and local e2e mock Stripe (`STRIPE_MOCK=1` with `E2E=1`). No network calls to Stripe in tests.
- End-of-day count UI lives on the sales page, only for products with stock tracking.

## Open issues / known gaps

- Real Stripe test-mode onboarding, wallets, and webhooks still need Ryan's platform setup. Automated tests use the mock.
- Refunds stay in the farmer's Stripe Dashboard.
- Farmer-side Tap to Pay / Terminal is out of scope.
- Saved-card prefill depends on Stripe Checkout + a Customer on the connected account; Link also covers returning buyers without the checkbox.
- If Checkout Session create fails after the invoice exists, the buyer is sent to the invoice page to pay another way.

## What Ryan still does (himself)

Env vars (names only): `DATABASE_URL`, `STRIPE_SECRET_KEY` (test), `STRIPE_WEBHOOK_SECRET`. Optional: `NEXT_PUBLIC_APP_URL`, and the `PAY_*` overrides above.

Stripe test-mode setup:

1. Create or use a Stripe platform account and turn on Connect, in test mode.
2. Put the test secret key and webhook secret in Vercel (and locally). Never commit them.
3. Add a Connect webhook at `https://honorstand.rutledgelogic.com/api/stripe/webhook`, scope **Connected accounts**, events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `account.updated`, `account.application.deauthorized`.
4. Set Connect branding for the hosted onboarding screens.
5. Connect a test account from `/manage/payments` and pay with Stripe test cards (for example `ACCT-000015`).
6. Live mode is a separate yes.

Account Link return: `/manage/payments?stripe=return`. Refresh: `/api/manage/stripe/refresh`.

## Next steps

1. Ryan reviews the PR. Do not merge, push to `main`, or change Vercel/Neon/DNS from this work.
2. After merge (Ryan only): set env vars, register the Connect webhook, run a test-mode connected account through onboarding and a test card.
3. If `type=standard` is unavailable on the new platform, confirm the controller fallback in Stripe logs and note it.

## Where inputs live

- Issue #2: Pay at the stand spec
- `.factory/spec.md`: v1
- Uploaded spec used in this build: `SPEC-pay-at-stand.md`
- Named Free Products path: `/workspace/free-products/honor-stand/SPEC-pay-at-stand.md`
