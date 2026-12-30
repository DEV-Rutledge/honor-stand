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
4. **Webhook and return check.** `POST /api/stripe/webhook` verifies `Stripe-Signature` on the raw body. Paid sessions mark the invoice Received. The return page can confirm if the webhook is late. Confirmation is idempotent and never touches stock. If `STRIPE_WEBHOOK_SECRET` is missing, the route returns 503 and the rest of the app still builds and runs.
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
- `NEXT_PUBLIC_APP_URL` is not used; return URLs use the request origin.
- CI and local e2e mock Stripe (`STRIPE_MOCK=1` with `E2E=1`). No network calls to Stripe in tests.
- End-of-day count UI lives on the sales page, only for products with stock tracking.

## Open issues / known gaps

- Ryan has set `STRIPE_SECRET_KEY` on Vercel Production and Preview and is turning on Connect. `STRIPE_WEBHOOK_SECRET` is added after merge. Until then the webhook route returns 503 and the app still builds and runs. Return-page confirmation can still mark a card payment Received.
- Automated tests use the mock. Real wallets and Connect webhooks still need the post-merge webhook setup.
- Refunds stay in the farmer's Stripe Dashboard.
- Farmer-side Tap to Pay / Terminal is out of scope.
- Saved-card prefill depends on Stripe Checkout + a Customer on the connected account; Link also covers returning buyers without the checkbox.
- If Checkout Session create fails after the invoice exists, the buyer is sent to the invoice page to pay another way.
- Restricted platform keys (`rk_test`) need Connect write permissions. A key missing `connected_account_write` (or a bad/missing key) is handled as a platform setup problem: owners see a friendly message on `/manage/payments`; buyers never see key or permission detail and fall back to cash/Venmo.

## 2026-12-29 — Stripe permission and authentication errors

PR: https://github.com/DEV-Rutledge/honor-stand/pull/4 (draft, against `main`). **Do not merge or deploy without Ryan's yes.**

Connect onboarding failed in production-like setup because `STRIPE_SECRET_KEY` was a restricted `rk_test` key without `connected_account_write`. Stripe raised `StripePermissionError` / `more_permissions_required`, and `/manage/payments` showed a generic failure.

What changed:

- Stripe permission errors, `more_permissions_required`, and authentication errors from a bad or missing platform key are mapped in the Stripe client (`src/lib/stripe.ts`) before they reach owners or buyers.
- `/manage/payments` and related owner routes show: card payments can't be set up right now because the site's Stripe connection needs more permissions, and the site admin should check the Stripe key. Key values and stack traces are never shown.
- The server logs a concise line with the Stripe error type, code, and missing permission name when Stripe provides it. Secrets are not logged.
- Buyers never see that owner message. If card checkout cannot start for this reason, one-step pay falls back to the invoice screen with cash/Venmo (and the other enabled options), same as a stand that is not connected.
- Setup docs now say the platform key must be a standard `sk_test` secret key, or a restricted key with Connect write permissions.
- Connect onboarding (`startOnboarding`) now counts only successful Account Link creations toward the 10/hour per-stand limit. Failed attempts (permission, auth, Connect not enabled, or any other error) refund the slot.
- Onboarding never shows the generic "Something went wrong on our side" for missing/invalid keys, missing permissions, or Connect not enabled on the platform account. Owners see a clear setup message instead.

### Existing rate-limit lockout

The counter lives in Postgres table `rate_events`, bucket `stripe-onboard:<stand_id>`. `allow()` only counts rows from the last hour (`windowSeconds = 3600`). Failed attempts recorded before this fix **clear by themselves when that hour rolls over**. No deploy-time migration is required.

If Ryan wants one stand unlocked immediately, look up the stand id and delete only that bucket:

```sql
-- stand id is stands.id for the locked-out stand
delete from rate_events where bucket = 'stripe-onboard:<stand_id>';
```

That is safe: it only removes onboarding rate-limit events for that one stand. Do not truncate `rate_events`. After this change, new failures no longer add rows.

Do not merge, push to `main`, or deploy without Ryan's yes.

## Env vars (names only, never values)

| Name                                                                                                    | Needed?                                                                                                                             | Vercel environments                                                                                                             |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                          | Yes, for the app to serve requests                                                                                                  | Production, Preview (already set for v1)                                                                                        |
| `STRIPE_SECRET_KEY`                                                                                     | Yes, to offer card checkout (test mode). Standard `sk_test` secret key, or restricted `rk_test` key with Connect write permissions. | Production, Preview (Ryan already set)                                                                                          |
| `STRIPE_WEBHOOK_SECRET`                                                                                 | Yes, after merge, for webhook confirmation                                                                                          | Production, Preview. Add after the Connect webhook exists. Missing secret: webhook returns 503; build and startup do not crash. |
| `NEXT_PUBLIC_APP_URL`                                                                                   | No                                                                                                                                  | Not used. Return URLs use the request origin.                                                                                   |
| Connect client id                                                                                       | No                                                                                                                                  | Account Links, not OAuth.                                                                                                       |
| Stripe publishable key                                                                                  | No                                                                                                                                  | Hosted Checkout is a server redirect.                                                                                           |
| `PAY_SAVE_CARD`, `PAY_CHECKOUT_EXPIRES_MINUTES`, `PAY_STRIPE_OVERRIDES_NOT_RECEIVED`, `PAY_CARD_TOGGLE` | No                                                                                                                                  | Optional overrides on Production and Preview. Unset uses `src/lib/pay-defaults.ts`.                                             |
| `STRIPE_MOCK`, `E2E`                                                                                    | CI / local e2e only                                                                                                                 | Do not set on Vercel.                                                                                                           |

## What Ryan still does (himself)

Stripe test-mode setup:

1. Honor Stand has its own Stripe test-mode sandbox. Finish turning on Connect.
2. `STRIPE_SECRET_KEY` is already on Vercel Production and Preview. Never commit or paste values. Use a standard `sk_test` secret key, or a restricted key with Connect write permissions.
3. After merge, add a Connect webhook at `https://honorstand.rutledgelogic.com/api/stripe/webhook`, scope **Connected accounts**, events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `account.updated`, `account.application.deauthorized`. Then set `STRIPE_WEBHOOK_SECRET` on Production and Preview. If Preview deployments should receive webhooks too, add a second endpoint for that preview URL.
4. Set Connect branding for the hosted onboarding screens.
5. Connect a test account from `/manage/payments` and pay with Stripe test cards (for example `4242424242424242`).
6. Live mode is a separate yes.

Account Link return: `/manage/payments?stripe=return`. Refresh: `/api/manage/stripe/refresh`.

## Next steps

1. Ryan reviews the PR. Do not merge, push to `main`, or change Vercel/Neon/DNS from this work.
2. After merge (Ryan only): register the Connect webhook, set `STRIPE_WEBHOOK_SECRET`, run a test-mode connected account through onboarding and a test card.
3. If `type=standard` is unavailable on the new platform, confirm the controller fallback in Stripe logs and note it.

## Where inputs live

- Issue #2: Pay at the stand spec
- `.factory/spec.md`: v1
- Uploaded spec used in this build: `SPEC-pay-at-stand.md`
- Named Free Products path: `/workspace/free-products/honor-stand/SPEC-pay-at-stand.md`

## Dec 29, 2026: Stand branding

This note is for the Claude engineering team. The repo is public: no keys, real business names, client details, or pricing.

### What was built

Farmers get one **Branding** tab at `/manage/branding` for stand name, tagline, logo, colors and an optional sign photo. Saved branding carries onto the buyer page, invoice/receipt, daily tally and printed sign. Logo generation is only a disabled **Logo design · coming soon** entry.

- Spec: GitHub issue #5, also attached during the build as `SPEC-stand-branding.md`
- Named Free Products path: `/workspace/free-products/honor-stand/SPEC-stand-branding.md`
- Built on `main` `62f7580` (includes PR #3)
- Merged to `main` as PR #6.

Slices:

1. Migration `003_stand_branding`, branding schema, resolver, farm-stand sign presets.
2. Branding tab, live buyer and sign previews, "Make it yours (optional)" after stand creation, Print tab link.
3. Buyer page and invoice/receipt branding.
4. Sign photo in Postgres, sign inherits brand colors, sign-only tagline and color overrides.
5. Daily tally header, optional stand name on large labels, Stripe branding help note, coming-soon entry.

### Decisions / calls

- Unsaved stands, including stands created after this ships, keep today's Prism look until the farmer saves branding.
- Owner app chrome stays the current look. Branding applies to buyer-facing surfaces, the printed sign, and a light tally header.
- "Powered by Honor Stand" always shows on the buyer page, receipt and sign.
- Shared tagline stays in `sign.tagline`. Sign override is `sign.taglineOverride`.
- Sign uses brand colors unless `sign.useOwnColors` is on. Migration turns that on for stands whose saved sign colors were not default white/black, so Prism purple and Charcoal signs keep those hex values as Custom.
- Wood preset is `#684828` on cream, slightly darker than the spec's `#6B4A2B`, so the existing 7:1 sign-theme test still passes (the spec pair measured 6.997:1).
- Sign photos are resized in the browser to 1600 px, re-encoded, EXIF dropped, stored as `bytea`, served from `/api/sign-photo/[slug]` with the same `nosniff` and `default-src 'none'` headers as logos.
- Stripe Checkout is not restyled. The Payments page shows the help note next to the Stripe connection. That note is a sibling of `StripeConnect`.
- No Bitter/Karla webfonts in this build: buyer pages keep Space Grotesk so the owner/buyer type stays consistent until Ryan decides the farm-stand chrome.

### Unconfirmed defaults (one config spot: `src/lib/brand-defaults.ts`)

1. Owner app keeps its current look (`ownerAppKeepsCurrentLook: true`).
2. "Powered by Honor Stand" always shows (`poweredByAlwaysShows: true`).
3. Existing stands keep their current look until the farmer saves branding (`unsavedStandsKeepCurrentLook: true`). New stands use the same rule.

## 2026-12-29 — UX pass: guided setup, fewer-tap checkout, card/Link only, demo stand

PR: https://github.com/DEV-Rutledge/honor-stand/pull/11 (draft, against `main`). **Do not merge or deploy without Ryan's yes.**

- Spec: GitHub issue #7, uploaded as `SPEC-ux-pass.md`
- Named Free Products path: `/workspace/free-products/honor-stand/SPEC-ux-pass.md` (issue #7 and the uploaded spec were used)

### Built

1. **Checkout filter.** `src/lib/stripe.ts` sends `allowed_payment_method_types: ["card", "link"]`. Installed SDK is stripe 23.4.0, API `2026-12-16.endive`. `SessionCreateParams` has `allowed_payment_method_types` and no create-time `payment_method_types`. Unit test mocks the Stripe client.
2. **Guided setup.** After the owner card, new stands go to `/manage/setup`. Progress lives in `stands.setup`. Steps: add items, make it yours (Branding tab), how buyers pay (plain-language Stripe copy), print QR, ready screen. Sales shows a dismissible checklist for unfinished stands.
3. **Cash/Venmo sheet.** Card-not-ready **Pay $X** and card-ready **I'll pay another way** open a sheet on the stand page. Cash confirm is in the same sheet. Invoice page stays for Stripe return, receipts, and no-JS.
4. **Demo stand.** Migration `004_ux_pass` adds `is_demo` and `setup` after branding's `003`, then seeds **Sunny Acres Farm Stand** at `/s/sunny-acres` with Stand green branding and tagline "Fresh from our farm". `/s/demo` redirects there. Card checkout is refused. Cash walkthrough is labeled **Demo, no charge**. Demo invoices older than a day are cleaned up. No usable owner key.
5. **Polish.** Friendlier empty states, `not-found` / `error` / owner `loading`, receipt **You're all done. Enjoy!** and **Back to the stand**, Try again on failed buyer requests, safe-area padding, row tap to add.

### Decisions

- Owner app keeps today's look. Buyer pages use #6 brand tokens.
- Branding setup step is shown now that #6 is on `main`. Progress says **Step n of 4**.
- Cash walkthrough on the demo is allowed. Card is always refused.
- Sheet creates the invoice when it opens so Venmo/Cash App links can include the invoice number. A single enabled method skips the method list.
- Setup reuses PR #4's owner Stripe permission/config messages, now on `main`.
- Migration is `004_ux_pass`, after `003_stand_branding`.

### Overlaps and merge order

- **PR #4** and **PR #6** are both merged. This branch merged `origin/main` twice (merge commits, no rebase, no force-push). Setup shows the same owner Stripe errors as Payments. Buyer pages keep #6 brand frames.
- This PR also touches Payments/`StripeConnect` only to add setup return URLs and pass through #4's `initialError`.

### Open issues

- Stripe test-mode Checkout on a real connected account was not run here. After deploy (Ryan's yes), confirm Affirm, Klarna, and Cash App Pay are gone and that Save my card still works.
- Preview deployments currently lack `DATABASE_URL` (it is set on Production only), so `/s/sunny-acres` on a preview URL cannot load until Preview gets a database.
- Root `loading.tsx` was left out so `notFound()` still returns HTTP 404.

### Next steps

1. Ryan reviews the draft PR. Do not merge, push to `main`, or deploy without his yes.
2. After deploy, run one Stripe test-mode checkout and screenshot `/s/sunny-acres`.

## 2026-12-29 — Demo branding, pay-bar clearance, and saved branding not showing

Draft PR against `main` after PR #11 merged at `e78cc58`. **Do not merge or deploy without Ryan's yes.**

### Production diagnosis

Ryan's stand `/s/sunny-acres-78smt` and the demo `/s/sunny-acres` both rendered the default Prism look (dark header, purple buttons, tagline "Add what you took, then check out."). The Branding tab preview showed Stand green / barn colors. The sign photo on Ryan's stand was saved. Responses were `no-store` with `x-vercel-cache: MISS`. Buyer, receipt, tally, and print pages still call `resolveBrand`. PR #11 did not drop #6's brand wiring, and this was not a cache problem.

**Root cause: saved, but not read.** The app `JSON.stringify`s jsonb values, then postgres.js `JSON.stringify`s them again because the bind is jsonb. Production stored `branding`, `sign`, `payments`, and `setup` as jsonb **strings**. `parseBranding` only accepted objects, so a saved brand looked unsaved and buyer pages kept the Prism look. PGlite stores the same bind as an object, so local tests stayed green. A local Postgres 16 repro confirmed `jsonb_typeof(branding) = string` for the old write path and `object` when the bind is a plain object.

The Branding tab also made this harder to see: the preview always painted the draft colors, sign photo upload saved immediately, and there was no **Unsaved changes** label. After this fix, a stand that already saved branding will show that brand on the next deploy even without saving again, because reads now parse jsonb strings. New saves store real jsonb objects.

### What changed

1. **jsonb read/write.** `src/lib/json.ts` parses jsonb strings (including a double-encoded string). Stand reads use it for branding, sign, payments, and setup. Writes bind objects, not pre-stringified JSON.
2. **Demo stand branding.** Migration `005_demo_stand_branding` sets Stand green branding and tagline "Fresh from our farm" on the existing `sunny-acres` demo row only. The seed upserts that same branding on the demo row. `is_demo` stays true. Other stands are not updated. Card checkout stays refused.
3. **Pay bar.** The buyer list pads the bottom by the sticky bar height plus `env(safe-area-inset-bottom)` so the last items scroll clear of **Pay $X**.
4. **Branding save UX.** Unsaved drafts show **Unsaved changes**. **Save branding** stays disabled until something changed. Copy says the preview is not live until save, and that the sign photo saves on upload.

### Tests

- Unit: seed and migration 005 update an existing unbranded demo row and leave another stand alone; `parseBranding` accepts jsonb strings.
- E2e: saved branding appears on `/s/[slug]` and the printed sign; last demo item sits fully above the pay bar at 390px and 1280px.

Do not merge, push to `main`, or deploy without Ryan's yes.

## 2026-12-29 — Feedback mascot (issue #10)

Draft PR against `main` after PR #12 merged at `64c5409`. **Do not merge or deploy without Ryan's yes.**

Farmers tap a farm-stand mascot in the owner app (`/manage`) to send an idea, a problem, or praise. Notes are stored in Honor Stand's own Postgres. No email, no third-party form, no analytics.

- Spec: GitHub issue #10
- Art: Brand's finished idle/happy WebP+PNG at 96 and 192 px, copied to `public/mascot/`. Preview, masters, 512 px files, and Blender source were not committed.
- Display size: 68 px on phones, 72 px on desktop. Button tap target is the image size (at least 44 px). Accessible name: "Send feedback or request a feature".
- Migration: `006_feedback_mascot`, after `main`'s `005_demo_stand_branding`. If another open PR also adds a migration, renumber this one.
- This branch merged `origin/main` (no rebase, no force-push).

### Built

1. Additive `feedback` table, owner `POST /api/manage/feedback`, cleaning, honeypot, duplicate guard, rate limits.
2. Mascot on every signed-in owner page via `OwnerShell`. Hidden on print, `/manage/signin`, `/start`, `/`, and buyer pages. Hide on this device; Settings can show it again.
3. Admin key in `HONOR_STAND_ADMIN_KEY` (Ryan sets it). `/admin` and `/api/admin/*` return 404 when the key is missing or shorter than 32 characters. Review list, statuses, filters, notes, delete, CSV.
4. `PRIVACY.md`, `/privacy`, footer and sheet links. Delete-stand copy says the stand name is removed from feedback.

### Decisions

- Owner-only in this build. Buyer mascot (`FEEDBACK_BUYER_MASCOT`) was left out.
- Branding and theme files were not changed. Mascot and sheet styles live in `feedback-mascot.css` so they do not depend on `/manage` theme tokens.
- Contact is stored only with consent. Deleting a stand keeps the note and clears stand id, name, and contact.
- Admin sessions are a signed HttpOnly cookie, 12 hours, SameSite=Strict. Changing the env var signs old sessions out.

### Ryan still does

1. Review the draft PR. Do not merge, push to `main`, or deploy without his yes.
2. Create a long random admin key himself, store it in his password manager, and set `HONOR_STAND_ADMIN_KEY` on Vercel. Never paste it into the repo, an issue, or chat.
3. After deploy (with his yes): open `/admin/feedback`, sign in, send a test note from a test stand.

## 2026-12-29 — Owner app farm-stand theme

Draft PR against `main` after PR #12 merged at `64c5409`. **Do not merge or deploy without Ryan's yes.**

Ryan decided the owner app (`/manage` and its sub-pages) should use the same warm farm-stand look as the buyer pages, instead of the Rutledge Prism chrome.

### What changed

- Flipped `ownerAppKeepsCurrentLook` to `false` in `src/lib/brand-defaults.ts`.
- `/manage` uses a farm-stand theme through CSS variables on `.owner-farm`: Stand green header, cream page, warm cards, field-green buttons. Tokens remap `--primary`, `--background`, `--muted-foreground`, and the rest, so owner controls follow without one-off color overrides.
- Owner chrome stays a fixed farm-stand default. If the farmer has saved branding, their main color is the accent stripe only. Buyer pages, receipts, and signs still use the farmer's full saved brand.
- Unsaved buyer stands still keep the Prism look (`unsavedStandsKeepCurrentLook: true`). **Powered by Honor Stand** is unchanged.
- Home, `/start`, and not-found keep the Prism public chrome.
- No data or migration changes.
- After PR #13 merged, this branch merged `origin/main` so the owner farm theme and the feedback mascot share `OwnerShell`.

### Tests

- Unit: owner default is farm-stand; unsaved owner accent is tomato; saved barn-red main color becomes the owner accent.
- E2e: `/manage`, setup, branding, and payments use the farm theme; unsaved buyer pages still show `.band-dark`; saved barn red paints the owner accent stripe; existing WCAG AA contrast coverage includes the owner pages.

Do not merge, push to `main`, or deploy without Ryan's yes.

## 2026-12-29 — Live "at the stand today" link

PR: https://github.com/DEV-Rutledge/honor-stand/pull/15 (draft, against `main`) for GitHub issue #9. **Do not merge or deploy without Ryan's yes.**

Farmers can share `/s/<slug>/today`, a read-only page that lists current items, prices, optional photos, and availability. The page polls `GET /api/s/<slug>/today` every 20 seconds while the tab is visible, with CDN cache headers so many viewers share one database read. No paid realtime service, cron, or new environment variable.

- Spec: GitHub issue #9
- Built from latest `main` after branding (#6), the UX pass (#11), the branding jsonb read fix (#12), the feedback mascot (#13), and the owner farm-stand theme (#14)
- Migration: `007_live_today`, after `main`'s `006_feedback_mascot`. Main's migrations stay numbered as they landed.
- Branding/theme files were left alone. The live page and share card consume `stand.branding` from `parseBranding`, which now reads jsonb objects and strings.

### Built

1. Additive columns `stands.live_version`, `live_changed_at`, `live` JSON (`showCounts`, `closed`) and table `product_photos`.
2. `bumpLiveVersion` on invoice create/cancel, product add/edit/hide/show/reorder, item photo add/remove, and live settings.
3. Public page, JSON endpoint, sold-out ordering, empty/closed/all-sold-out copy, demo banner on `/s/sunny-acres/today`.
4. Optional item photos: browser resize to 800 px / 150 KB, owner upload, public serve with nosniff.
5. Open Graph / Twitter tags, 1200×630 share card, versioned share URLs, SMS text.
6. Sales **Share today's stand** card with Share, Copy link, Copy text, counts toggle and closed toggle. Checkout keeps a small **Share what's here today** link. Sign and label QRs still open `/s/<slug>`.

### Decisions

- Separate live page, not a mode of checkout.
- Counts on by default; "Low" at 3 or fewer.
- Closed is a manual switch. Checkout is unchanged when closed.
- Demo stand is readable and still refuses card checkout. Demo owner APIs stay locked.
- Polling, not SSE. Idle tabs pause after 15 minutes.

### Next steps

1. Ryan reviews the draft PR. Do not merge, push to `main`, or deploy without his yes.
2. After deploy, paste a sample stand live link into a text message and Facebook's Sharing Debugger.

## 2026-12-29 — Preorders and pickup holds

Draft PR against latest `main` after PRs #13, #14, and #15 merged (`7bc4f13`). **Do not merge or deploy without Ryan's yes.**

Issue #8. Built behind flags, off by default. No billing or subscription code. No paid-tier price in UI copy.

### Flags

- `PREORDERS_ENABLED` is the deployment kill-switch. Unset means the app behaves as before: no Preorders tab, no buyer links, preorder routes 404.
- `stands.preorders_enabled` is the per-stand unlock. Until billing exists, Ryan (or a script he runs) sets it. There is no purchase flow.
- When the kill-switch is on and a stand is not unlocked, the farmer sees a Preorders tab with a coming-soon note and no prices. Buyers see nothing.
- Demo stand `sunny-acres` stays read-only. Card checkout stays refused. Preorders stay closed.

Unlock a stand by hand:

```sql
update stands set preorders_enabled = true where slug = 'the-stand-slug' and is_demo = false;
```

### What was built

1. Migration `009_preorders`. Main keeps `006_feedback_mascot` and `007_live_today` exactly as numbered. `008` is a spare.
2. Owner Preorders tab: items (fixed or deposit), pickup windows, cancellation note, pickup list, scan or type a code, no-show, refund, CSV.
3. Buyer `/s/<slug>/preorder` and private `/p/<token>` with pickup code and QR.
4. Holds with row locks. Unpaid holds expire with Checkout (30 minutes) plus lazy cleanup.
5. Pay-ahead uses existing Connect Standard direct charges on the farmer's account. Application fee is 0. Test mode only. Reuses Checkout, webhook, and PR #4 owner/buyer Stripe error copy. Buyers have no cash/Venmo preorder path; the farmer can still hand-enter an off-platform order.
6. Daily tally gets a separate Preorders block. Stand Expected/Shortfall stay unchanged.
7. Linked preorder items reduce stand stock on the checkout page and on `/s/<slug>/today`.

### Money and copy

- Buyer money goes to the farmer's Stripe account. Rutledge never holds funds.
- Billing, when Ryan names a price, will be a flat monthly fee paid by the farmer. This build does not implement that.
- Product copy never states a paid-tier price.

### Tests

- Unit: flag off/on, last-unit hold, Checkout params, webhook confirm/expire/paid-after-release, deposit amount, pickup refusal, CSV formula protection, shared stock.
- E2e (Playwright sets `PREORDERS_ENABLED=1`): locked stand hides buyer preorders; unlocked stand can reserve, pay mock Checkout, and show the pickup list. Demo stays closed.

### Ryan still does

1. Review the draft. Do not merge, push to `main`, or deploy without his yes.
2. Leave `PREORDERS_ENABLED` unset on Vercel until he wants the feature visible.
3. After merge, add `charge.refunded` to the Connect webhook if preorders will be turned on.
4. Unlock test stands himself. Do not set a price in the product.

## 2026-12-29 — Mascot stays bottom-right, walks, and sits

Draft PR against latest `main` after PR #16 merged at `a39cdb3`. **Do not merge or deploy without Ryan's yes.**

Ryan's `/manage` screenshot at 1280 px showed the helper floating mid-right. He asked for it to stay on the bottom-right of the viewport and to walk a little and sit every so often.

### What changed

- The mascot button is `position: fixed` at the bottom-right, with `env(safe-area-inset-*)` offsets, so it stays visible while the owner page scrolls.
- Brand's pack still has idle and happy frames only. Walk and sit are CSS transforms on those frames: a short left/right wander near the right corner (about 40 px on phones, 56 px on desktop), a flip to face travel, a waddle bob, and a squash settle on sit. Idle art is used while sitting.
- Motion pauses while the feedback sheet is open or the tab is hidden. `prefers-reduced-motion` keeps him still in the corner.
- If a sticky or fixed bar sits on the bottom edge, the mascot lifts above it. Owner pages already pad the footer so the helper does not cover the links. Changes stay in the mascot component and CSS so they do not collide with the farm-stand owner theme, the live stand page, or preorders.
- Tap target stays at least 44 px (68 px phone, 72 px desktop) and remains clickable mid-walk. **Hide this button** is unchanged.

### Tests

- Unit: wander clamp, facing, beat timing, sticky-bar lift.
- E2e: bottom-right placement at 390 and 1280, stays put after scroll, reduced-motion stillness, click while walking, existing hide/restore path.

Do not merge, push to `main`, or deploy without Ryan's yes.

## 2026-12-30 — Home page copy: owner sign-in, Stripe, cards

Draft PR against latest `main`. **Do not merge or deploy without Ryan's yes.**

The public home page still said there was no account to set up and that buyers paid only with Venmo, Cash App, PayPal, Square or cash. Launch posts start Dec 30 at 9 AM ET, so the landing copy needed to match how the app works now.

### What changed

- Home hero and steps now say farmers start a stand and sign in with an owner card; buyers scan the QR sign and pay by card, Apple Pay, Google Pay or Link on the farmer's own Stripe account, or with Venmo, Cash App, PayPal, Square or cash. Money goes straight to the farmer. Honor Stand never holds it and takes no cut. Daily tally is named. The product stays free, with no monthly fee.
- Root metadata description (used for link previews) matches that story.
- Other public pages were checked for the old "no account" claim. `/start`, `/privacy`, and `/manage/signin` did not repeat it. Buyer `/s/` pages were left alone.
- Copy does not state a paid-tier price, promise offline checkout or live Stripe mode, or mention preorders.

### Tests

- Existing CI: lint, typecheck, unit, build, e2e. Home layout and CTAs are unchanged.

Do not merge, push to `main`, or deploy without Ryan's yes.

## 2026-12-30 — Browsable farm-stand buyer page

Draft PR https://github.com/DEV-Rutledge/honor-stand/pull/20 against latest `main` after PR #17 merged at `9e1cdef`. **Do not merge or deploy without Ryan's yes.**

Buyers on `/s/<stand>` see stall sections when a stand has more than 6 items and more than one category. Tiny or single-section stands still show items directly. Cart and the sticky pay bar stay up across sections. Deep links use `?section=` (hash also works).

### Data

- Migration `010_product_categories`: nullable `products.category` and `products.category_label`. Uncategorized items display under Other. No keyword inference.
- Migration `011_demo_stand_cleanup`: idempotent delete of invoices, sales, checkouts and holds tied only to demo stands.
- Owner Products page has a section picker: Meats, Dairy, Eggs, Produce, Baked goods, Plants & flowers, Other, plus an optional custom label. Custom labels group after the fixed list and before Other.
- Empty sections stay hidden. Fully sold-out sections sort last. No owner reordering in v1.
- The `<= 6` skip counts every listed item, in stock or not.

### Look and retune

- Brand crate art lives in `public/sections/` (webp with png fallback). Config is `src/lib/sections.config.json`, wired through `src/lib/stand-sections.ts`.
- Plants & flowers uses the empty crate and placeholder accent `#5E7A3A` until Brand sends an icon. Swap the plants entry in `stand-sections.ts`.
- Sold-out tiles use the empty crate.
- Tile frame, accents, Karla labels, hover and focus rings follow Brand's README. The farmer's stand color still drives only the header, awning band and cart button.
- Live page `/s/<slug>/today` groups by the same sections when over the threshold.

### Demo and pay bar

- Demo stand `sunny-acres` never writes invoices, sales or holds. Card checkout stays refused. Pay opens a static preview labeled **Demo, no charge** (Card, Apple Pay/Google Pay, Link, Cash, Venmo) and never calls Stripe.
- Pay-bar clearance uses CSS on first paint, including empty carts and safe-area inset.

### Tests

- Unit: category mapping, grouping, skip threshold, sold-out order, demo writes refused, cleanup migration.
- E2e: open/close section, cart across back, pay bar, tiny stand, demo preview, first-load last tile clear of the bar, keyboard focus.

Do not merge, push to `main`, or deploy without Ryan's yes.

## 2026-12-30 — Support contact

Draft PR against latest `main`. **Do not merge or deploy without Ryan's yes.**

Farmers can email `ryan@rutledgelogic.com` (mailto subject **Honor Stand help**). The address lives in `src/lib/support.ts`. It shows on the public and owner footers, Settings **Help & support**, the setup flow, and Stripe/payments owner errors. Buyer stand pages do not get a payment-dispute contact; not-found says to contact the farmer for a purchase.

## 2026-12-30 — Test-sale mode

Draft PR against `main`. **Do not merge or deploy without Ryan's yes.**

Farmers can try their own stand checkout without creating a real numbered invoice. Test sales never use `next_invoice_no`, never change stock, and never appear in the daily tally, payments list, Needs checking, or CSV export.

### Built

1. Owner-only `/s/<slug>/test`. Signed-in owner of that stand only. Buyers who open the URL are sent to sign-in. The public demo stand stays closed.
2. One tap **Try a test sale** on Sales and on the setup ready screen.
3. Buyer-style cart on the farmer's real items and prices. Banner and pay sheet say **Test sale, no charge**.
4. Card, Apple Pay / Google Pay, and Link are a static preview when card checkout is ready. No Stripe Checkout Session is created. Cash, Venmo, and the other saved options show their normal instructions, marked as a test, with `TEST` in place of an invoice number. Payment apps are not opened.
5. Finish lands on **Test sale complete. No charge. Nothing was saved to your sales.** then **Back to sales**.
6. No migration. Test sales are not written to Postgres. Main now has `010_product_categories` and `011_demo_stand_cleanup` from PR #20. This change does not take those numbers. If a later follow-up needs a schema change, use the next free number after `011`.

### Decisions

- Separate test route. Buyer `/s/<slug>` keeps #20's checkout, viewport-locked pay bar, section cart, and demo **Demo, no charge** preview. The test page reuses that same Shop layout with a test-only pay sheet that never writes invoices or opens Stripe.
- Reuses #20's static pay-options preview idea (Card, Apple Pay / Google Pay, Link) for card, without copying the demo stand's "nothing is for sale" path.
- Test mode does not open Venmo, Cash App, PayPal, Square, or Stripe, so a practice tap cannot move money.
- Preorders stay behind their flag. No billing code.

### Overlap with PR #20

- `docs/HANDOFF-claude.md` keeps #20's section and this test-sale section.
- Buyer page `/s/<slug>` keeps #20's checkout and pay bar. Test-sale mode wraps that layout on `/s/<slug>/test` and does not change the public demo preview.

### Tests

- Unit: test-sale labels, no invoice number in instructions, first real invoice is still #1.
- E2e: one-tap start, cash walkthrough, tally/export stay empty, next real checkout is #1, card preview never opens mock Stripe, setup ready link, unsigned visitor redirected.

## 2026-12-30 — Stand sign and QR kit

Draft PR against latest `main` after PR #21 merged at `e0d2510`. **Do not merge or deploy without Ryan's yes.**

Farmers can print a full stand kit from Print → **Sign & QR kit** (`/manage/print?tab=kit`): Letter or A4 full sign, half-sheet with a cut line, stand QR stickers, and price cards. Kit pieces say **Scan, pick, pay** and list three numbered steps. The existing Stand sign tab still says **Scan to shop & pay**. Product labels keep error correction M and `margin: 2`. Kit QR codes are SVG, error correction Q, quiet zone 4 modules, black on white, and point at clean `/s/<slug>` URLs (optional `/today`) with no tracking parameters.

### Defaults Ryan accepted

- Mascot on the sign is optional and off by default. The 512 px idle PNG is `public/mascot/mascot-idle-512.png`.
- Public demo kit: `/s/sunny-acres/kit` (and `/s/demo/kit`). Read-only, `noindex`, 404 for any other slug.
- Wood stays `#684828`.
- Per-item price cards ship in v1. Per-category cards appear when the stand uses stall sections.

### Data

- No migration. Kit choices live in `stands.sign`: `kitTarget`, `kitSteps`, `kitMascot`, `kitPaper`. Missing keys get defaults so old signs keep working. `showPayments` is shared with the Stand sign tab. Saving the old sign form keeps the kit keys.
- If a later change needs a schema migration, use `012`. Main already has `010_product_categories` and `011_demo_stand_cleanup`.

### Overlap

- `docs/HANDOFF-claude.md` keeps the home-page, sections, support, and test-sale notes, then this kit section.
- Setup step 4 keeps the test-sale ready link from #21 and adds the kit link.

### Tests

- Unit: kit defaults, old sign JSON, URL builder, payment lines, QR options, decode at print size, layouts, contrast.
- E2e: kit tab, pieces, target, payment toggle, print media, setup link and `printedAt`, demo kit and 404, no third-party requests. Existing sign and label tests stay in place.

Do not merge, push to main, or deploy without Ryan's yes.
