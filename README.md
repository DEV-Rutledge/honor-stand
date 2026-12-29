# Honor Stand

A free checkout for honor stands and self-serve farm stands. Buyers scan a QR code, see today's items and prices,
add what they took, and pay by card or wallet on the farmer's own Stripe account, or through Venmo, Cash App, PayPal,
Square or cash. Every checkout is a numbered invoice, so owners always know what left the stand and what was paid for.

![Honor Stand: the buyer's invoice and the owner's sales log](docs/screenshot.png)

**Use it:** [honorstand.rutledgelogic.com](https://honorstand.rutledgelogic.com)

## What owners get

- **Prices that change from your phone.** QR codes hold only the stand and item, so labels never need reprinting for a price change.
- **A sales log.** Every checkout is an invoice (#1, #2, …) with the items and prices at that moment, the payment option and the time.
  Daily totals, items sold, totals by payment option, CSV export.
- **Card payments that confirm themselves.** Connect your own Stripe account from Payments. Buyers tap Pay and finish on Stripe Checkout
  (card, Apple Pay, Google Pay, Link). The invoice marks Received when Stripe confirms. Honor Stand never holds the money and takes no fee.
- **A daily tally.** Expected vs received, what's still short, and flags for unclaimed, unconfirmed, and stock gaps.
- **Payments you can check off.** Cash, Venmo, Cash App, PayPal and Square still work as before. The invoice number goes into the payment note.
  Tap Received or Not received once you see the money. Checkouts nobody claimed after 2 hours are flagged.
- **Labels in many sizes.** Avery 5160/8160, 5167, 5163, 5164, 22805, 22806, 22807 (round), 94102 (weatherproof), full sheet, A4 70 × 37 mm,
  or a custom size in inches or mm. Copies per product, start on a partly used sheet, and nudge to line up with your printer.
- **A sign with your branding.** Title line, tagline, footer, logo, colors (with a contrast check), in Letter, A4, 11 × 17, 5 × 7 or a fold-over table tent.
- **A live "at the stand today" link.** Share `/s/<your-stand>/today` so neighbors can see what's left. The page updates on its own. Sales has Share, Copy link and Copy text. Sharing again later posts a fresh preview. If a preview looks stale, Facebook's Sharing Debugger can re-scrape one URL.
- **A Branding tab.** Logo, colors, stand name, tagline and an optional sign photo. Saved branding shows on the buyer page, receipt, daily tally and printed sign.
- **No email, no password.** You get an owner card with a key and a QR code to sign in on another phone. Keep it safe.

## What it doesn't do (yet)

Venmo/Cash App/PayPal APIs, email or SMS receipts, buyer accounts with passwords, and offline checkout.
Preorders stay off unless `PREORDERS_ENABLED` is set and a stand is unlocked by hand.

## Run your own copy

1. Import this repo into Vercel.
2. Add a Postgres database. The free Neon plan from the Vercel Marketplace sets `DATABASE_URL` for you.
   Any Postgres works; the tables are created automatically on the first request.
3. Optional card payments (test mode): set `STRIPE_SECRET_KEY`. Use a standard `sk_test` secret key, or a restricted
   `rk_test` key that has Connect write permissions (including creating connected accounts and Account Links). A
   restricted key missing those permissions cannot start Connect onboarding. Add `STRIPE_WEBHOOK_SECRET` after the
   Connect webhook exists. Without the webhook secret the webhook route returns 503 and the rest of the app still
   builds and runs. Leave the Stripe vars blank and the stand keeps working with Venmo, Cash App, PayPal, Square and cash.
4. Deploy.

### Stripe test-mode setup

Use test-mode keys only. Never put live keys in the repo or in chat.

1. Turn on Connect for the platform in the Stripe test Dashboard.
2. Set `STRIPE_SECRET_KEY` (test) on Production and Preview. The platform key must be a standard `sk_test` secret
   key, or a restricted key with Connect write permissions. After merge, add `STRIPE_WEBHOOK_SECRET` on those same
   environments. No publishable key, Connect client id, or `NEXT_PUBLIC_APP_URL` is required.
3. After merge, add a Connect webhook for **Connected accounts** at
   `https://honorstand.rutledgelogic.com/api/stripe/webhook` with:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`,
   `account.updated`, `account.application.deauthorized`, and `charge.refunded` if preorders are on.
4. Onboarding uses Stripe Account Links (return to `/manage/payments`, refresh at `/api/manage/stripe/refresh`).
   There is no OAuth redirect URI to register.
5. Connect a test connected account from `/manage/payments`, then pay with a Stripe test card.

## Develop

```bash
npm install
echo 'DATABASE_URL=pglite:./.pglite' > .env.local   # in-process Postgres, no server needed
npm run dev
npm run lint && npm run typecheck && npm test && npm run build
npm run test:e2e    # Playwright at phone and desktop sizes, on an in-memory database
```

Stack: Next.js App Router, strict TypeScript, Tailwind, zod, Postgres (postgres.js in production, PGlite in tests). Spec and plan live in `.factory/`.

## Privacy

No accounts for buyers, no analytics, no third-party scripts on buyer pages other than the redirect to Stripe Checkout.
A buyer who chooses "Save my card" gets a random HttpOnly cookie; only its hash is stored, mapped to a Stripe Customer
on that stand's connected account. A stand's data (products, invoices, logo and sign photo) is stored in its database and deleted with the stand.
Signed-in farmers can send feedback from the owner app. Those notes stay in this app's database; see [PRIVACY.md](PRIVACY.md).

---

Built by Ryan at [Rutledge Logic](https://rutledgelogic.com). Want it set up for your stand, with weatherproof labels? Get in touch there.
MIT licensed.
