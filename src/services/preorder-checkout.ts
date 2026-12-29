import type { Db } from "@/db";
import { hashKey, newId } from "@/lib/keys";
import { CARD_MINIMUM_CENTS, PAY_DEFAULTS } from "@/lib/pay-defaults";
import { DEMO_CARD_REFUSED } from "@/lib/demo";
import { preordersLiveForStand } from "@/lib/preorder-flag";
import { getStripe, StripeKeyError, stripeConfigured } from "@/lib/stripe";
import {
  createHold,
  orderById,
  orderByToken,
  releaseHold,
  type PreorderOrder,
} from "./preorders";
import { allow } from "./rate-limit";
import { cardReady, getStandStripe } from "./stand-stripe";
import { RateLimited, type Stand } from "./stands";

export type PreorderCheckoutRow = {
  id: string;
  standId: string;
  orderId: string;
  accountId: string;
  sessionId: string;
  paymentIntentId: string | null;
  paymentKind: "full" | "deposit" | "balance";
  amountCents: number;
  status: "created" | "paid" | "expired" | "amount_mismatch" | "paid_after_release" | "refunded";
  refundedCents: number;
};

type Row = {
  id: string;
  stand_id: string;
  order_id: string;
  account_id: string;
  session_id: string;
  payment_intent_id: string | null;
  payment_kind: PreorderCheckoutRow["paymentKind"];
  amount_cents: number;
  status: PreorderCheckoutRow["status"];
  refunded_cents: number;
};

const COLS =
  "id, stand_id, order_id, account_id, session_id, payment_intent_id, payment_kind, amount_cents, status, refunded_cents";

function toRow(r: Row): PreorderCheckoutRow {
  return {
    id: r.id,
    standId: r.stand_id,
    orderId: r.order_id,
    accountId: r.account_id,
    sessionId: r.session_id,
    paymentIntentId: r.payment_intent_id,
    paymentKind: r.payment_kind,
    amountCents: r.amount_cents,
    status: r.status,
    refundedCents: r.refunded_cents,
  };
}

export async function preorderCheckoutBySession(db: Db, sessionId: string) {
  const rows = await db.query<Row>(`select ${COLS} from preorder_checkouts where session_id = $1`, [
    sessionId,
  ]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function preorderCheckoutByIntent(db: Db, paymentIntentId: string) {
  const rows = await db.query<Row>(
    `select ${COLS} from preorder_checkouts where payment_intent_id = $1`,
    [paymentIntentId],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

async function buyerCustomer(db: Db, standId: string, accountId: string, buyerKey: string | null) {
  if (!buyerKey) return null;
  const rows = await db.query<{ customer_id: string; account_id: string }>(
    "select customer_id, account_id from buyer_customers where stand_id = $1 and buyer_key_hash = $2",
    [standId, hashKey(buyerKey)],
  );
  const r = rows[0];
  return r && r.account_id === accountId ? r.customer_id : null;
}

export async function startPreorderCheckout(
  db: Db,
  stand: Stand,
  order: PreorderOrder,
  origin: string,
  opts: {
    saveCard: boolean;
    buyerKey: string | null;
    paymentKind: "full" | "deposit" | "balance";
  },
): Promise<{ url: string; token: string; buyerKey?: string }> {
  if (stand.isDemo) throw new Error(DEMO_CARD_REFUSED);
  if (!preordersLiveForStand(stand)) throw new Error("Preorders aren't open on this stand");
  const ready = cardReady(await getStandStripe(db, stand.id));
  const amount =
    opts.paymentKind === "balance" ? (order.balanceCents ?? 0) : order.dueNowCents;
  if (!ready || amount < CARD_MINIMUM_CENTS) {
    throw new Error("Card payment isn't available for this total");
  }
  if (opts.paymentKind !== "balance" && order.status !== "held") {
    throw new Error("This hold can't be paid anymore");
  }
  if (opts.paymentKind === "balance" && order.balanceStatus !== "due") {
    throw new Error("No balance is due");
  }
  if (!(await allow(db, `preorder-checkout:${stand.id}`, 20, 60))) {
    throw new RateLimited("This stand is very busy. Wait a minute and try again.");
  }

  const stripe = await getStripe();
  const conn = (await getStandStripe(db, stand.id))!;
  const open = await db.query<Row>(
    `select ${COLS} from preorder_checkouts
     where order_id = $1 and payment_kind = $2 and status = 'created'
       and created_at > now() - interval '30 minutes'
     order by created_at desc limit 1`,
    [order.id, opts.paymentKind],
  );
  if (open[0]) {
    const session = await stripe.retrieveCheckoutSession(open[0].account_id, open[0].session_id);
    if (session.url && session.status === "open") return { url: session.url, token: order.token };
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
    await db.query(
      `insert into buyer_customers (stand_id, buyer_key_hash, account_id, customer_id)
       values ($1, $2, $3, $4)
       on conflict (stand_id, buyer_key_hash) do update set
         account_id = excluded.account_id, customer_id = excluded.customer_id`,
      [stand.id, hashKey(buyerKey), conn.accountId, customerId],
    );
  }

  const prior = await db.query<{ n: number }>(
    "select count(*)::int as n from preorder_checkouts where order_id = $1 and payment_kind = $2",
    [order.id, opts.paymentKind],
  );
  const attempt = (prior[0]?.n ?? 0) + 1;
  const expiresAt = Math.floor(Date.now() / 1000) + PAY_DEFAULTS.checkoutExpiresMinutes * 60;
  const line = order.lines[0];
  const session = await stripe.createCheckoutSession({
    accountId: conn.accountId,
    standId: stand.id,
    kind: "preorder",
    preorderOrderId: order.id,
    paymentKind: opts.paymentKind,
    customerEmail: order.buyerEmail ?? undefined,
    lines: [
      {
        name:
          opts.paymentKind === "balance"
            ? `Balance for ${line?.name ?? "preorder"}`
            : opts.paymentKind === "deposit"
              ? `Deposit for ${line?.name ?? "preorder"}`
              : (line?.name ?? "Preorder"),
        unitCents: amount,
        qty: 1,
      },
    ],
    successUrl: `${origin}/p/${order.token}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${origin}/p/${order.token}?canceled=1`,
    expiresAt,
    customerId: customerId ?? undefined,
    saveCard: saveCard || !!customerId,
    idempotencyKey: `hs-preorder-${order.id}-${opts.paymentKind}-${attempt}`,
  });
  if (!session.url) throw new Error("Stripe didn't return a checkout page");

  await db.query(
    `insert into preorder_checkouts
       (id, stand_id, order_id, account_id, session_id, payment_intent_id, payment_kind, amount_cents, status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,'created')`,
    [
      newId(),
      stand.id,
      order.id,
      conn.accountId,
      session.id,
      session.paymentIntentId,
      opts.paymentKind,
      amount,
    ],
  );
  return { url: session.url, token: order.token, buyerKey: issuedKey };
}

export async function reserveAndCheckout(
  db: Db,
  stand: Stand,
  input: unknown,
  origin: string,
  opts: { saveCard: boolean; buyerKey: string | null },
) {
  const order = await createHold(db, stand, input);
  try {
    const started = await startPreorderCheckout(db, stand, order, origin, {
      ...opts,
      paymentKind: order.deposit ? "deposit" : "full",
    });
    return started;
  } catch (e) {
    await releaseHold(db, order.id, stand.id);
    throw e;
  }
}

export type PreorderConfirm =
  | { ok: true; already: boolean }
  | { ok: false; reason: "missing" | "account" | "amount" | "unpaid" | "released" };

export async function confirmPreorderSession(
  db: Db,
  session: {
    id: string;
    paymentStatus: string | null;
    amountTotal: number | null;
    currency: string | null;
    paymentIntentId: string | null;
  },
  eventAccount: string | undefined,
): Promise<PreorderConfirm> {
  if (session.paymentStatus !== "paid") return { ok: false, reason: "unpaid" };
  const checkout = await preorderCheckoutBySession(db, session.id);
  if (!checkout) return { ok: false, reason: "missing" };
  if (!eventAccount || eventAccount !== checkout.accountId) return { ok: false, reason: "account" };

  const order = await orderById(db, checkout.standId, checkout.orderId);
  if (!order) return { ok: false, reason: "missing" };

  if (session.currency !== "usd" || session.amountTotal !== checkout.amountCents) {
    await db.query(
      "update preorder_checkouts set status = 'amount_mismatch', payment_intent_id = coalesce($2, payment_intent_id) where id = $1",
      [checkout.id, session.paymentIntentId],
    );
    return { ok: false, reason: "amount" };
  }

  if (checkout.status === "paid") {
    return { ok: true, already: true };
  }

  if (checkout.paymentKind === "balance") {
    await db.query(
      `update preorder_orders set balance_status = 'paid_card',
         paid_cents = paid_cents + $2, confirmed_by = coalesce(confirmed_by, 'stripe')
       where id = $1`,
      [order.id, checkout.amountCents],
    );
    await db.query(
      `update preorder_checkouts set status = 'paid', paid_at = now(),
         payment_intent_id = coalesce($2, payment_intent_id) where id = $1`,
      [checkout.id, session.paymentIntentId],
    );
    return { ok: true, already: false };
  }

  const released = order.status === "expired" || order.status === "cancelled";
  if (released) {
    let reserved = false;
    try {
      const line = order.lines[0];
      if (line) {
        const item = await db.query<{ qty_offered: number }>(
          "select qty_offered from preorder_items where id = $1 and stand_id = $2",
          [line.itemId, order.standId],
        );
        const used = await db.query<{ n: number }>(
          `select coalesce(sum(l.qty),0)::int as n from preorder_order_lines l
           join preorder_orders o on o.id = l.order_id
           where l.item_id = $1 and o.stand_id = $2
             and o.stock_returned = false
             and (o.status in ('reserved','picked_up','no_show','paid_after_release')
               or (o.status = 'held' and o.hold_expires_at > now() - interval '2 minutes'))`,
          [line.itemId, order.standId],
        );
        if ((item[0]?.qty_offered ?? 0) - (used[0]?.n ?? 0) >= line.qty) {
          await db.query(
            `update preorder_orders set status = 'reserved', paid_cents = $2, confirmed_by = 'stripe',
               hold_expires_at = null where id = $1`,
            [order.id, checkout.amountCents],
          );
          reserved = true;
        }
      }
    } catch {
      reserved = false;
    }
    if (!reserved) {
      await db.query(
        `update preorder_orders set status = 'paid_after_release', paid_cents = $2, confirmed_by = 'stripe'
         where id = $1`,
        [order.id, checkout.amountCents],
      );
    }
    await db.query(
      `update preorder_checkouts set status = $3, paid_at = now(),
         payment_intent_id = coalesce($2, payment_intent_id) where id = $1`,
      [checkout.id, session.paymentIntentId, reserved ? "paid" : "paid_after_release"],
    );
    return reserved ? { ok: true, already: false } : { ok: false, reason: "released" };
  }

  await db.query(
    `update preorder_orders set status = 'reserved', paid_cents = $2, confirmed_by = 'stripe',
       hold_expires_at = null where id = $1`,
    [order.id, checkout.amountCents],
  );
  await db.query(
    `update preorder_checkouts set status = 'paid', paid_at = now(),
       payment_intent_id = coalesce($2, payment_intent_id) where id = $1`,
    [checkout.id, session.paymentIntentId],
  );
  return { ok: true, already: false };
}

export async function confirmPreorderFromReturn(db: Db, token: string, sessionId: string | null) {
  const found = await orderByToken(db, token);
  if (!found || !stripeConfigured()) return;
  const conn = await getStandStripe(db, found.standId);
  if (!conn) return;
  let sid = sessionId;
  if (!sid) {
    const open = await db.query<{ session_id: string }>(
      `select session_id from preorder_checkouts where order_id = $1 order by created_at desc limit 1`,
      [found.order.id],
    );
    sid = open[0]?.session_id ?? null;
  }
  if (!sid) return;
  const checkout = await preorderCheckoutBySession(db, sid);
  if (!checkout || checkout.orderId !== found.order.id) return;
  const stripe = await getStripe();
  try {
    const session = await stripe.retrieveCheckoutSession(checkout.accountId, sid);
    await confirmPreorderSession(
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
    if (e instanceof StripeKeyError) return;
    throw e;
  }
}

export async function markPreorderCheckoutExpired(db: Db, sessionId: string, eventAccount?: string) {
  const checkout = await preorderCheckoutBySession(db, sessionId);
  if (!checkout) return false;
  if (eventAccount && eventAccount !== checkout.accountId) return true;
  await db.query(
    "update preorder_checkouts set status = 'expired' where id = $1 and status = 'created'",
    [checkout.id],
  );
  if (checkout.paymentKind !== "balance") {
    await releaseHold(db, checkout.orderId, checkout.standId);
  }
  return true;
}

export async function applyPreorderRefund(
  db: Db,
  paymentIntentId: string | null,
  amountRefunded: number,
  eventAccount?: string,
) {
  if (!paymentIntentId) return;
  const checkout = await preorderCheckoutByIntent(db, paymentIntentId);
  if (!checkout) return;
  if (eventAccount && eventAccount !== checkout.accountId) return;
  await db.query(
    `update preorder_checkouts set status = 'refunded', refunded_cents = $2 where id = $1`,
    [checkout.id, amountRefunded],
  );
  const order = await orderById(db, checkout.standId, checkout.orderId);
  if (!order || order.status === "picked_up") {
    if (order) {
      await db.query("update preorder_orders set status = 'refunded' where id = $1", [order.id]);
    }
    return;
  }
  await db.query(
    `update preorder_orders set status = 'refunded', cancel_requested_at = null where id = $1`,
    [checkout.orderId],
  );
}

export async function refundPreorder(
  db: Db,
  stand: Stand,
  orderId: string,
  amountCents: number,
) {
  const order = await orderById(db, stand.id, orderId);
  if (!order) throw new Error("Order not found");
  const paidRows = await db.query<Row>(
    `select ${COLS} from preorder_checkouts
     where order_id = $1 and stand_id = $2 and status in ('paid','paid_after_release')
     order by created_at`,
    [orderId, stand.id],
  );
  const already = paidRows.reduce((s, r) => s + r.refunded_cents, 0);
  const paid = paidRows.reduce((s, r) => s + r.amount_cents, 0);
  if (amountCents <= 0 || amountCents > paid - already) {
    throw new Error("Refund amount must be more than zero and no more than what's left to refund");
  }
  const stripe = await getStripe();
  let left = amountCents;
  for (const row of paidRows) {
    if (left <= 0) break;
    const can = row.amount_cents - row.refunded_cents;
    if (can <= 0 || !row.payment_intent_id) continue;
    const take = Math.min(can, left);
    await stripe.createRefund(
      row.account_id,
      row.payment_intent_id,
      take,
      `hs-preorder-refund-${row.id}-${row.refunded_cents + take}`,
    );
    await db.query(
      `update preorder_checkouts set refunded_cents = refunded_cents + $2,
         status = case when refunded_cents + $2 >= amount_cents then 'refunded' else status end
       where id = $1`,
      [row.id, take],
    );
    left -= take;
  }
  if (amountCents >= paid - already) {
    await db.query(
      `update preorder_orders set status = 'refunded', cancel_requested_at = null
       where id = $1 and stand_id = $2`,
      [orderId, stand.id],
    );
  }
}
