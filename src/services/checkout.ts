import type { Db } from "@/db";
import { hashKey, newId } from "@/lib/keys";
import { CARD_MINIMUM_CENTS, PAY_DEFAULTS } from "@/lib/pay-defaults";
import { DEMO_CARD_REFUSED } from "@/lib/demo";
import { getStripe, StripeKeyError, stripeConfigured } from "@/lib/stripe";
import { createInvoice, invoiceByToken, type Invoice } from "./invoices";
import { allow } from "./rate-limit";
import { cardReady, getStandStripe } from "./stand-stripe";
import { RateLimited, type Stand } from "./stands";

export type CheckoutRow = {
  id: string;
  standId: string;
  invoiceId: string;
  accountId: string;
  sessionId: string;
  paymentIntentId: string | null;
  amountCents: number;
  status: "created" | "paid" | "expired" | "amount_mismatch" | "paid_after_cancel";
  createdAt: Date;
};

type Row = {
  id: string;
  stand_id: string;
  invoice_id: string;
  account_id: string;
  session_id: string;
  payment_intent_id: string | null;
  amount_cents: number;
  status: CheckoutRow["status"];
  created_at: Date | string;
};

const COLS =
  "id, stand_id, invoice_id, account_id, session_id, payment_intent_id, amount_cents, status, created_at";

function toCheckout(r: Row): CheckoutRow {
  return {
    id: r.id,
    standId: r.stand_id,
    invoiceId: r.invoice_id,
    accountId: r.account_id,
    sessionId: r.session_id,
    paymentIntentId: r.payment_intent_id,
    amountCents: r.amount_cents,
    status: r.status,
    createdAt: new Date(r.created_at),
  };
}

export function canOfferCard(totalCents: number, ready: boolean): boolean {
  return ready && totalCents >= CARD_MINIMUM_CENTS;
}

async function buyerCustomer(
  db: Db,
  standId: string,
  accountId: string,
  buyerKey: string | null,
): Promise<string | null> {
  if (!buyerKey) return null;
  const rows = await db.query<{ customer_id: string; account_id: string }>(
    "select customer_id, account_id from buyer_customers where stand_id = $1 and buyer_key_hash = $2",
    [standId, hashKey(buyerKey)],
  );
  const r = rows[0];
  return r && r.account_id === accountId ? r.customer_id : null;
}

async function rememberCustomer(
  db: Db,
  standId: string,
  accountId: string,
  buyerKey: string,
  customerId: string,
) {
  await db.query(
    `insert into buyer_customers (stand_id, buyer_key_hash, account_id, customer_id)
     values ($1, $2, $3, $4)
     on conflict (stand_id, buyer_key_hash) do update set
       account_id = excluded.account_id, customer_id = excluded.customer_id`,
    [standId, hashKey(buyerKey), accountId, customerId],
  );
}

async function openCheckout(db: Db, invoiceId: string): Promise<CheckoutRow | null> {
  const rows = await db.query<Row>(
    `select ${COLS} from stripe_checkouts
     where invoice_id = $1 and status = 'created' and created_at > now() - interval '30 minutes'
     order by created_at desc limit 1`,
    [invoiceId],
  );
  return rows[0] ? toCheckout(rows[0]) : null;
}

export async function checkoutBySession(db: Db, sessionId: string): Promise<CheckoutRow | null> {
  const rows = await db.query<Row>(`select ${COLS} from stripe_checkouts where session_id = $1`, [
    sessionId,
  ]);
  return rows[0] ? toCheckout(rows[0]) : null;
}

export async function checkoutsForStandDay(
  db: Db,
  standId: string,
  invoiceIds: string[],
): Promise<CheckoutRow[]> {
  if (!invoiceIds.length) return [];
  const rows = await db.query<Row>(
    `select ${COLS} from stripe_checkouts where stand_id = $1 and invoice_id = any($2::uuid[])`,
    [standId, invoiceIds],
  );
  return rows.map(toCheckout);
}

/** Expire any still-open Checkout Session so a cancelled or cash-paid invoice can't be charged later. */
export async function expireOpenCheckouts(db: Db, invoiceId: string): Promise<void> {
  const rows = await db.query<Row>(
    `select ${COLS} from stripe_checkouts where invoice_id = $1 and status = 'created'`,
    [invoiceId],
  );
  if (!rows.length || !stripeConfigured()) {
    if (rows.length) {
      await db.query(
        "update stripe_checkouts set status = 'expired' where invoice_id = $1 and status = 'created'",
        [invoiceId],
      );
    }
    return;
  }
  const stripe = await getStripe();
  for (const r of rows) {
    await stripe.expireCheckoutSession(r.account_id, r.session_id);
    await db.query(
      "update stripe_checkouts set status = 'expired' where id = $1 and status = 'created'",
      [r.id],
    );
  }
}

export async function startCheckout(
  db: Db,
  stand: Stand,
  invoice: Invoice,
  origin: string,
  opts: { saveCard: boolean; buyerKey: string | null },
): Promise<{ url: string; token: string; buyerKey?: string }> {
  if (stand.isDemo) throw new Error(DEMO_CARD_REFUSED);
  const ready = cardReady(await getStandStripe(db, stand.id));
  if (!canOfferCard(invoice.totalCents, ready)) {
    throw new Error("Card payment isn't available for this total");
  }
  if (invoice.status !== "open" && invoice.status !== "buyer_paid") {
    throw new Error("This invoice can't be paid by card anymore");
  }
  if (!(await allow(db, `checkout-stand:${stand.id}`, 20, 60))) {
    throw new RateLimited("This stand is very busy. Wait a minute and try again.");
  }
  if (!(await allow(db, `checkout-invoice:${invoice.id}`, 5, 600))) {
    throw new RateLimited("Too many card attempts for this invoice. Wait a few minutes.");
  }

  const stripe = await getStripe();
  const conn = (await getStandStripe(db, stand.id))!;
  const existing = await openCheckout(db, invoice.id);
  if (existing) {
    const session = await stripe.retrieveCheckoutSession(existing.accountId, existing.sessionId);
    if (session.url && session.status === "open") {
      return { url: session.url, token: invoice.token };
    }
  }

  const saveCard = PAY_DEFAULTS.saveCardEnabled && opts.saveCard;
  let buyerKey = opts.buyerKey;
  let customerId = await buyerCustomer(db, stand.id, conn.accountId, buyerKey);
  let issuedKey: string | undefined;
  if (saveCard && !customerId) {
    const customer = await stripe.createCustomer(conn.accountId);
    customerId = customer.id;
    if (!buyerKey) {
      buyerKey = newId().replace(/-/g, "") + newId().replace(/-/g, "");
      issuedKey = buyerKey;
    }
    await rememberCustomer(db, stand.id, conn.accountId, buyerKey, customerId);
  }

  const prior = await db.query<{ n: number }>(
    "select count(*)::int as n from stripe_checkouts where invoice_id = $1",
    [invoice.id],
  );
  const attempt = (prior[0]?.n ?? 0) + 1;
  const expiresAt = Math.floor(Date.now() / 1000) + PAY_DEFAULTS.checkoutExpiresMinutes * 60;
  const session = await stripe.createCheckoutSession({
    accountId: conn.accountId,
    invoiceId: invoice.id,
    standId: stand.id,
    invoiceNumber: invoice.number,
    lines: invoice.lines.map((l) => ({ name: l.name, unitCents: l.unitCents, qty: l.qty })),
    successUrl: `${origin}/i/${invoice.token}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${origin}/i/${invoice.token}?canceled=1`,
    expiresAt,
    customerId: customerId ?? undefined,
    saveCard: saveCard || !!customerId,
    idempotencyKey: `hs-checkout-${invoice.id}-${attempt}`,
  });
  if (!session.url) throw new Error("Stripe didn't return a checkout page");

  await db.query(
    `insert into stripe_checkouts
       (id, stand_id, invoice_id, account_id, session_id, payment_intent_id, amount_cents, status)
     values ($1, $2, $3, $4, $5, $6, $7, 'created')`,
    [
      newId(),
      stand.id,
      invoice.id,
      conn.accountId,
      session.id,
      session.paymentIntentId,
      invoice.totalCents,
    ],
  );
  return { url: session.url, token: invoice.token, buyerKey: issuedKey };
}

export async function payCart(
  db: Db,
  stand: Stand,
  cart: unknown,
  origin: string,
  opts: { saveCard: boolean; buyerKey: string | null },
) {
  if (stand.isDemo) throw new Error(DEMO_CARD_REFUSED);
  const invoice = await createInvoice(db, stand, cart);
  try {
    return await startCheckout(db, stand, invoice, origin, opts);
  } catch {
    return { url: `/i/${invoice.token}`, token: invoice.token };
  }
}

export type ConfirmResult =
  | { ok: true; already: boolean }
  | { ok: false; reason: "missing" | "account" | "amount" | "cancelled" | "unpaid" | "ignored" };

/**
 * Marks a card payment Received. Safe to run twice. Never touches stock.
 * Used by the webhook and by the buyer's return page.
 */
export async function confirmPaidSession(
  db: Db,
  session: {
    id: string;
    paymentStatus: string | null;
    amountTotal: number | null;
    currency: string | null;
    paymentIntentId: string | null;
  },
  eventAccount: string | undefined,
): Promise<ConfirmResult> {
  if (session.paymentStatus !== "paid") return { ok: false, reason: "unpaid" };
  const checkout = await checkoutBySession(db, session.id);
  if (!checkout) return { ok: false, reason: "missing" };
  if (!eventAccount || eventAccount !== checkout.accountId) return { ok: false, reason: "account" };

  const invRows = await db.query<{
    id: string;
    stand_id: string;
    status: string;
    total_cents: number;
    confirmed_by: string | null;
  }>(
    "select id, stand_id, status, total_cents, confirmed_by from invoices where id = $1 and stand_id = $2",
    [checkout.invoiceId, checkout.standId],
  );
  const inv = invRows[0];
  if (!inv) return { ok: false, reason: "missing" };

  if (session.currency !== "usd" || session.amountTotal !== inv.total_cents) {
    await db.query(
      "update stripe_checkouts set status = 'amount_mismatch', payment_intent_id = coalesce($2, payment_intent_id) where id = $1",
      [checkout.id, session.paymentIntentId],
    );
    return { ok: false, reason: "amount" };
  }

  if (inv.status === "cancelled") {
    await db.query(
      `update stripe_checkouts set status = 'paid_after_cancel', paid_at = now(),
         payment_intent_id = coalesce($2, payment_intent_id) where id = $1`,
      [checkout.id, session.paymentIntentId],
    );
    return { ok: false, reason: "cancelled" };
  }

  if (inv.status === "received" && inv.confirmed_by === "stripe") {
    await db.query(
      "update stripe_checkouts set status = 'paid', paid_at = coalesce(paid_at, now()) where id = $1",
      [checkout.id],
    );
    return { ok: true, already: true };
  }

  if (inv.status === "not_received" && !PAY_DEFAULTS.stripeOverridesNotReceived) {
    return { ok: false, reason: "ignored" };
  }

  await db.query(
    `update invoices set status = 'received', method = 'card', confirmed_by = 'stripe',
       paid_cents = $2, settled_at = now()
     where id = $1`,
    [inv.id, session.amountTotal],
  );
  await db.query(
    `update stripe_checkouts set status = 'paid', paid_at = now(),
       payment_intent_id = coalesce($2, payment_intent_id) where id = $1`,
    [checkout.id, session.paymentIntentId],
  );
  return { ok: true, already: false };
}

export async function confirmFromReturn(
  db: Db,
  token: string,
  sessionId: string | null,
): Promise<void> {
  const found = await invoiceByToken(db, token);
  if (!found || !stripeConfigured()) return;
  const conn = await getStandStripe(db, found.standId);
  if (!conn) return;
  let sid = sessionId;
  if (!sid) {
    const open = await db.query<{ session_id: string }>(
      `select session_id from stripe_checkouts where invoice_id = $1 order by created_at desc limit 1`,
      [found.invoice.id],
    );
    sid = open[0]?.session_id ?? null;
  }
  if (!sid) return;
  const checkout = await checkoutBySession(db, sid);
  if (!checkout || checkout.invoiceId !== found.invoice.id) return;
  const stripe = await getStripe();
  try {
    const session = await stripe.retrieveCheckoutSession(checkout.accountId, sid);
    await confirmPaidSession(
      db,
      {
        id: session.id,
        paymentStatus: session.paymentStatus,
        amountTotal: session.amountTotal,
        currency: session.currency,
        paymentIntentId: session.paymentIntentId,
      },
      checkout.accountId,
    );
  } catch (e) {
    // Buyers must not see platform key problems; the webhook can still confirm later.
    if (e instanceof StripeKeyError) return;
    throw e;
  }
}

export async function markCheckoutExpired(db: Db, sessionId: string, eventAccount?: string) {
  const checkout = await checkoutBySession(db, sessionId);
  if (!checkout) return;
  if (eventAccount && eventAccount !== checkout.accountId) return;
  await db.query(
    "update stripe_checkouts set status = 'expired' where id = $1 and status = 'created'",
    [checkout.id],
  );
}
