# Spec: Honor Stand

status: approved
approved_by: Ryan, 2026-12-20 (asked to implement in chat). Open questions taken at my lean: name Honor Stand; stock drops at checkout.
repo: DEV-Rutledge/honor-stand (public)
listing: Rutledge Logic Labs catalog (`rutledge-free`, `rutledge.json` with `app_url`), and Tool Finder's Rutledge free option for
"take card and phone payments at a self-serve stand"

> This repo is public, so this file is too. Keep prospect, client and pricing details out of it.

## Why

Tool Finder's first research batch found the gap. Self-serve stands either post a bare Venmo QR code, which shows no products,
records nothing and makes the buyer do the math, or they pay about $10/month for an ordering page. Honor Stand does the useful part for free:
buyers see today's items and prices, scan or tap what they took, and pay the right total through the owner's own payment app.
The owner gets a numbered invoice for every checkout, so they always know what left the stand and what was paid for.

## Problems this design solves (Ryan, 2026-12-20)

| Problem                                 | Solution                                                                                                                                                                                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prices change often                     | QR codes hold only the stand and item id. Prices live on the server, so a change on the owner's phone is live instantly. Labels never need reprinting for a price change.                                                                                       |
| Owner can't see what sold               | Every checkout creates a numbered invoice (#1, #2…) with items, price snapshots, method and time, stored whether or not the buyer pays. Daily sales log, items sold, totals by method, CSV export.                                                              |
| Third-party payments can't be confirmed | The invoice number travels in the payment note ("Honor Stand #42"). The buyer marks "I paid"; the owner checks each invoice off with one tap: Received / Not received. Unclaimed invoices are flagged. Phase 2 adds card checkout that confirms itself (below). |

## Who it's for

Owners of honor stands, roadside farm stands, egg and flower stands, U-pick fields and cottage food shelves that nobody staffs, and their buyers,
who arrive with a phone and often no cash.

## User stories

**Owner**

- Start a stand in a minute: stand name, products, prices, payment options. No email, no password.
- Change a price or mark something sold out from my phone and have it live at the stand right away.
- Print QR labels in the size my label sheets are, and a sign with my stand's name, tagline, logo and colors.
- See every sale as an invoice: what was taken, how they said they paid, and whether I got the money.
- Check off payments as I see them land in Venmo/Cash App/PayPal/Square, and spot invoices nobody paid.
- Export sales to CSV for my books.

**Buyer**

- Scan the sign or a label, see items and today's prices, add what I took, and pay with the total filled in.
- No app install, no account, works in my phone's browser.
- Get a receipt on screen with the invoice number.

## How it works

```
 OWNER  /manage (on their phone)                   BUYER at the stand
 ───────────────────────────────                   ─────────────────────────────────────────
 Products: name, price, stock (optional),          Scan sign QR  → /s/<stand>      (all items)
   sold out toggle. Edits are live.                Scan a label  → /s/<stand>?i=<item> (adds it)
 Payments: Venmo, Cash App, PayPal, Square, cash   "Scan an item" button scans more labels in-page
 Print: sign + labels (sizes below)                Cart (kept on the buyer's phone) → Checkout
 Sales: invoices by day, items sold, totals,              │
   one-tap Received / Not received, CSV                   ▼  server prices the cart from the database
                                                   Invoice #42 created  → /i/<private link>
                                                     Venmo:    amount + "Honor Stand #42: 2 Eggs, 1 Honey"
                                                     Cash App: amount, "add #42 to the note"
                                                     PayPal:   amount, "add #42 to the note"
                                                     Square:   shows $14.00 to enter, "add #42 to the note"
                                                     Cash:     "Put $14.00 in the box, write #42 on the bill" (optional)
                                                   "I paid" → invoice shows "Buyer says paid"
```

## Invoices

- Number: per stand, sequential, never reused (`#1`, `#2`, …), assigned atomically by the database.
- Holds: line items with name and unit price **as they were at checkout**, quantities, total, the payment method chosen, created time,
  buyer-claimed time, owner-confirmed time, status.
- Status: `open` (created, buyer hasn't said they paid) → `buyer_paid` → `received` or `not_received`; or `cancelled` by the buyer before paying.
  Open invoices older than 2 hours show as **Unclaimed** in the owner's view.
- Stock (optional per product): reduced when an invoice is created, restored if it's cancelled. Stock 0 shows "Sold out" to buyers.
- Prices are always computed on the server from the database. The buyer's phone never sends a price.
- The buyer's invoice page is reached only through its private link (a long random token). It shows items, total, status and pay buttons, and nothing about other sales.

## Payment links (the buyer can edit the amount in their app before paying)

| Option   | Link the app builds                                                            | Pre-fills                                   |
| -------- | ------------------------------------------------------------------------------ | ------------------------------------------- |
| Venmo    | `https://venmo.com/u/<username>?txn=pay&amount=<total>&note=<note>`            | amount and note with the invoice number     |
| Cash App | `https://cash.app/$<cashtag>/<total>`                                          | amount; page tells the buyer to add `#42`   |
| PayPal   | `https://paypal.me/<name>/<total>USD`                                          | amount; page tells the buyer to add `#42`   |
| Square   | the owner's own "Collect a payment" link with "Allow buyer to enter amount" on | nothing; page shows the total and `#42`     |
| Cash     | none                                                                           | page shows the total and the invoice number |

Handles are validated against each app's allowed characters. Only `venmo.com`, `cash.app`, `paypal.me`, `square.link` and `checkout.square.site`
are accepted as payment hosts. Anything else is refused when the owner saves it.

## Printing

### Labels

Each label: a QR code to `/s/<stand>?i=<item>`, the product name, and "Scan to add". Price is **off by default** (it can change any time);
the owner can turn it on per print.
Built-in sheet presets (US Letter unless noted):

| Preset                             | Size                                                   | Per sheet             |
| ---------------------------------- | ------------------------------------------------------ | --------------------- |
| Avery 5160 / 8160 (address)        | 1 × 2⅝ in                                              | 30                    |
| Avery 5167 (return address)        | ½ × 1¾ in                                              | 80 (QR only, no name) |
| Avery 5163 (shipping)              | 2 × 4 in                                               | 10                    |
| Avery 5164 (shipping)              | 3⅓ × 4 in                                              | 6                     |
| Avery 22806 (square)               | 2 × 2 in                                               | 12                    |
| Avery 22805 (square)               | 1½ × 1½ in                                             | 24                    |
| Avery 22807 (round)                | 2 in circle                                            | 12                    |
| Avery 94102 (square, weatherproof) | 2 × 2 in                                               | 12                    |
| Full sheet                         | 8½ × 11 in                                             | 1                     |
| A4 3 × 8                           | 70 × 37 mm                                             | 24                    |
| Custom                             | width, height, columns, rows, margins, gaps (in or mm) | any                   |

- Choose which products and how many copies of each; start at any position on a partly used sheet.
- A preview shows the sheet before printing; printing uses the browser's print dialog at 100% scale, with a "print a test page on plain paper first" tip.
- Labels smaller than 1 in show the QR only, so it stays scannable.

### Sign

- **Title line** (required, up to 40 characters, defaults to the stand name), **tagline** (optional, up to 80), **footer line** (optional, up to 80,
  e.g. "Thank you for supporting our farm").
- **Logo** (optional): PNG, JPG or WebP up to 300 KB, shown above the title. Stored with the stand, never shared elsewhere.
- **Colors:** a background and an accent from a set of high-contrast pairs (the app blocks combinations that fail contrast), or plain black and white.
- **Payment lines** (on by default): "Venmo @name · Cash App $tag · PayPal name · Cash", for buyers who'd rather pay directly.
- **Sizes:** Letter, A4, 11 × 17 in, 5 × 7 in card, and a half-letter table tent (folds into a standing card with the QR on both sides).
- The QR code always prints black on white with a quiet border, whatever the colors, so it scans in sun and shade.

## Owner access (no email, no password)

- Starting a stand creates an **owner key** (a long random secret). It's stored on the owner's phone in a secure cookie, and only its hash is stored on the server.
- The app shows the key once, with an **owner card** to print or save: the key as text and as a QR code for signing in on another device.
- Lose the key and every device, and the stand can't be managed. The app says this plainly and asks the owner to save the card before continuing.
- Settings: sign out, sign in on another device, replace the key (old devices are signed out), delete the stand and all its data.

## Platform and stack

- Next.js App Router, strict TypeScript, Tailwind, shadcn/ui, Rutledge Prism (light), Space Grotesk self-hosted, npm, deployed on Vercel at
  `honorstand.rutledgelogic.com`.
- Postgres, provider-agnostic via `DATABASE_URL`. Recommended: Neon free tier through the Vercel Marketplace (it sleeps when idle and wakes on the next request).
  Not Supabase's free tier: its projects pause after a week of inactivity, which would break a stand buyers visit now and then.
- Every table carries `stand_id`, and every query is scoped by it (the multi-tenant rule from the workspace standards). The database is only reached from
  server code; no client ever talks to it directly.
- Raw SQL migrations in `db/migrations`, a thin query layer, and an in-process Postgres (PGlite) for unit and end-to-end tests, so tests need no external database.
- QR generation on the server (SVG). In-page scanning with the camera, using the browser's barcode detector where it exists and a JavaScript decoder elsewhere (iPhone Safari).
- zod at every boundary: request bodies, URL parameters, uploaded logos, payment handles.

## Security and abuse

- Owner routes require the owner cookie; the key is compared in constant time against its hash. Mutations require JSON requests from the site's own origin.
- Buyers can only create invoices for active products of that stand, at most 30 lines and 50 per line.
- Limits stored in the database: at most 20 new invoices per stand per minute, and 5 new stands per network address per hour.
- Logos are checked by their actual bytes (PNG/JPEG/WebP signature), not just the file name, and served with a fixed image content type.
- All owner-entered text is rendered as text, never HTML. No analytics, no cookies for buyers, no third-party requests except the payment link the buyer taps.

## Acceptance criteria

1. An owner starts a stand, adds 3 products and 2 payment options, prints a sign and labels, and a buyer on another device sees the same items.
2. Changing a price is live for buyers on the next page load, with no reprint. Labels printed before the change still work.
3. Scanning two labels in a row from the phone camera builds one cart.
4. Checkout creates invoice #1, then #2, per stand, with server-side prices. Sending a price from the client changes nothing.
5. Venmo links carry the total and "Honor Stand #N: items"; Cash App and PayPal carry the total; Square and cash show the total and `#N`.
6. The owner's sales view shows each invoice's items, method and status; Received / Not received works; unclaimed invoices are flagged; CSV export matches.
7. Stock decreases on checkout, is restored on cancel, and shows Sold out at 0.
8. Every label preset and a custom size print with correct dimensions in the preview (checked against the preset's size within 1 mm).
9. The sign shows the title line, tagline, footer, logo and chosen colors; a color pair that fails contrast can't be saved; the QR is always black on white.
10. Another stand's owner cookie can't read or change this stand (tested), and a buyer can't open someone else's invoice without its private link.
11. Payment hosts outside the allowed list are refused.
12. No sideways scroll at 360 and 390px; 44px tap targets (56px on buyer buttons); AA contrast everywhere and AAA for totals.

## Phase 2 (not in v1)

- **Card checkout that confirms itself:** Stripe Connect. Each owner connects their own Stripe account; buyers pay by card on a Stripe page;
  a webhook marks the invoice Received. Needs: Ryan's Stripe platform account with Connect enabled, its keys in Vercel, and a fee decision. This is the natural paid tier.
- Square API checkout as an alternative for owners already on Square.
- Email or text receipts, multiple owners per stand, weekly summary email.

## Out of scope (v1)

Taking card payments inside the app, automatic payment confirmation, accounts with passwords, inventory across several stands, offline buyer checkout
(the buyer's phone needs signal to create an invoice; the page says so if it has none).

## Human steps

1. Approve this spec.
2. Vercel: import `DEV-Rutledge/honor-stand`; add Neon from the Vercel Marketplace (free) so `DATABASE_URL` is set; run the migrations (one command in the README).
3. Add `honorstand.rutledgelogic.com` in Vercel and the DNS record at Hostinger.
4. Add the `rutledge-free` topic to the repo.

## Open questions

1. Name: "Honor Stand"?
2. Should unclaimed invoices (buyer never tapped "I paid") also reduce stock, or only after the buyer claims payment? My lean: reduce at checkout, since the items are gone either way.
