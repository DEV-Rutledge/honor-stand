# Honor Stand

A free checkout for honor stands and self-serve farm stands. Buyers scan a QR code, see today's items and prices,
add what they took, and pay through the owner's own Venmo, Cash App, PayPal, Square or cash. Every checkout is a
numbered invoice, so owners always know what left the stand and what was paid for.

![Honor Stand: the buyer's invoice and the owner's sales log](docs/screenshot.png)

**Use it:** [honorstand.rutledgelogic.com](https://honorstand.rutledgelogic.com)

## What owners get
- **Prices that change from your phone.** QR codes hold only the stand and item, so labels never need reprinting for a price change.
- **A sales log.** Every checkout is an invoice (#1, #2, …) with the items and prices at that moment, the payment option and the time.
  Daily totals, items sold, totals by payment option, CSV export.
- **Payments you can check off.** The invoice number goes into the payment note (Venmo fills it in; buyers add it for Cash App, PayPal and Square).
  Tap Received or Not received once you see the money. Checkouts nobody claimed after 2 hours are flagged.
- **Labels in many sizes.** Avery 5160/8160, 5167, 5163, 5164, 22805, 22806, 22807 (round), 94102 (weatherproof), full sheet, A4 70 × 37 mm,
  or a custom size in inches or mm. Copies per product, start on a partly used sheet, and nudge to line up with your printer.
- **A sign with your branding.** Title line, tagline, footer, logo, colors (with a contrast check), in Letter, A4, 11 × 17, 5 × 7 or a fold-over table tent.
- **No email, no password.** You get an owner card with a key and a QR code to sign in on another phone. Keep it safe.

## What it doesn't do (yet)
It can't take card payments itself or confirm that a payment landed. It hands buyers to the owner's own payment app, and the owner checks it off.
Card checkout that confirms itself (Stripe) is planned: see `.factory/spec.md`, Phase 2.

## Run your own copy
1. Import this repo into Vercel.
2. Add a Postgres database. The free Neon plan from the Vercel Marketplace sets `DATABASE_URL` for you.
   Any Postgres works; the tables are created automatically on the first request.
3. Deploy.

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
No accounts for buyers, no analytics, no cookies for buyers, no third-party scripts. A stand's data (products, invoices, logo)
is stored in its database and deleted with the stand.

---

Built by Ryan at [Rutledge Logic](https://rutledgelogic.com). Want it set up for your stand, with weatherproof labels? Get in touch there.
MIT licensed.
