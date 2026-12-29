import Stripe from "stripe";
import { afterEach, describe, expect, it } from "vitest";
import {
  constructWebhookEvent,
  setStripeForTests,
  webhookSecret,
  type StripePort,
} from "@/lib/stripe";
import { CARD_MINIMUM_CENTS, PAY_DEFAULTS } from "@/lib/pay-defaults";
import {
  canOfferCard,
  confirmFromReturn,
  confirmPaidSession,
  expireOpenCheckouts,
  startCheckout,
} from "@/services/checkout";
import {
  buyerCancel,
  buyerPaid,
  createInvoice,
  invoiceByToken,
  ownerSetStatus,
} from "@/services/invoices";
import { addProduct } from "@/services/products";
import { salesCsv } from "@/services/sales";
import {
  cardReady,
  disconnectStripe,
  getStandStripe,
  refreshAccountStatus,
  setCardOffered,
  startOnboarding,
  stripeStatus,
} from "@/services/stand-stripe";
import { dailyTally } from "@/services/tally";
import { saveStockCounts, stockCountsForDay } from "@/services/stock-counts";
import { createStand, updatePayments } from "@/services/stands";
import { handleStripeEvent } from "@/services/webhook";
import { POST as stripeWebhook } from "@/app/api/stripe/webhook/route";
import { freshDb } from "./db";

function fakeStripe(): StripePort & {
  lastCheckout: Parameters<StripePort["createCheckoutSession"]>[0] | null;
} {
  const accounts = new Map<
    string,
    { id: string; chargesEnabled: boolean; detailsSubmitted: boolean }
  >();
  const sessions = new Map<
    string,
    {
      id: string;
      url: string;
      status: string;
      paymentStatus: string;
      amountTotal: number;
      currency: string;
      paymentIntentId: string | null;
      customerId: string | null;
      accountId: string;
    }
  >();
  let n = 0;
  const port: StripePort & {
    lastCheckout: Parameters<StripePort["createCheckoutSession"]>[0] | null;
  } = {
    lastCheckout: null,
    async createStandardAccount() {
      const a = { id: `acct_test_${++n}`, chargesEnabled: false, detailsSubmitted: false };
      accounts.set(a.id, a);
      return a;
    },
    async createAccountLink(accountId) {
      return { url: `https://connect.stripe.test/onboard/${accountId}` };
    },
    async retrieveAccount(accountId) {
      const a = accounts.get(accountId);
      if (!a) throw new Error("missing account");
      return a;
    },
    async createCustomer() {
      return { id: `cus_test_${++n}` };
    },
    async createCheckoutSession(input) {
      port.lastCheckout = input;
      const amount = input.lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
      const s = {
        id: `cs_test_${++n}`,
        url: `https://checkout.stripe.test/${n}`,
        status: "open",
        paymentStatus: "unpaid",
        amountTotal: amount,
        currency: "usd",
        paymentIntentId: null as string | null,
        customerId: input.customerId ?? null,
        accountId: input.accountId,
      };
      sessions.set(s.id, s);
      return s;
    },
    async retrieveCheckoutSession(accountId, sessionId) {
      const s = sessions.get(sessionId);
      if (!s || s.accountId !== accountId) throw new Error("missing session");
      return s;
    },
    async expireCheckoutSession(_accountId, sessionId) {
      const s = sessions.get(sessionId);
      if (s) s.status = "expired";
    },
    async createRefund() {
      return { id: "re_test" };
    },
    constructEvent() {
      throw new Error("use constructWebhookEvent");
    },
  };
  (port as unknown as { _accounts: typeof accounts; _sessions: typeof sessions })._accounts =
    accounts;
  (port as unknown as { _sessions: typeof sessions })._sessions = sessions;
  return port;
}

async function standWithCard() {
  process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
  const db = await freshDb();
  const stripe = fakeStripe();
  setStripeForTests(stripe);
  const { stand } = await createStand(db, {
    name: "Sunny Acres",
    timeZone: "America/Chicago",
    clientId: "pay",
  });
  const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 10 });
  await updatePayments(db, stand.id, { venmo: "sunny-acres", cash: true });
  await startOnboarding(db, stand.id, "https://honorstand.test");
  const row = (await getStandStripe(db, stand.id))!;
  const accounts = (
    stripe as unknown as {
      _accounts: Map<string, { chargesEnabled: boolean; detailsSubmitted: boolean }>;
    }
  )._accounts;
  const acc = accounts.get(row.accountId)!;
  acc.chargesEnabled = true;
  acc.detailsSubmitted = true;
  await refreshAccountStatus(db, stand.id);
  return { db, stand, eggs, stripe, accountId: row.accountId };
}

afterEach(() => {
  setStripeForTests(null);
  delete process.env.STRIPE_SECRET_KEY;
});

describe("agreed defaults", () => {
  it("keeps the four product defaults in one module", () => {
    expect(PAY_DEFAULTS.saveCardEnabled).toBe(true);
    expect(PAY_DEFAULTS.checkoutExpiresMinutes).toBe(30);
    expect(PAY_DEFAULTS.stripeOverridesNotReceived).toBe(true);
    expect(PAY_DEFAULTS.cardToggleEnabled).toBe(true);
    expect(CARD_MINIMUM_CENTS).toBe(50);
  });
});

describe("Connect account handling", () => {
  it("creates a Standard account for the stand and hides card until charges are enabled", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    const db = await freshDb();
    const stripe = fakeStripe();
    setStripeForTests(stripe);
    const { stand } = await createStand(db, { name: "Hill Farm", timeZone: "UTC", clientId: "c1" });
    const { url } = await startOnboarding(db, stand.id, "https://honorstand.test");
    expect(url).toContain("https://connect.stripe.test/onboard/acct_test_");
    const status = await stripeStatus(db, stand.id);
    expect(status.connected).toBe(true);
    expect(status.cardReady).toBe(false);
    expect(cardReady(await getStandStripe(db, stand.id))).toBe(false);
  });

  it("does not let another stand read or disconnect this connection", async () => {
    const { db, stand } = await standWithCard();
    const { stand: other } = await createStand(db, {
      name: "Other",
      timeZone: "UTC",
      clientId: "c2",
    });
    expect(await getStandStripe(db, other.id)).toBeNull();
    await disconnectStripe(db, other.id);
    expect((await getStandStripe(db, stand.id))?.disconnectedAt).toBeNull();
    expect(cardReady(await getStandStripe(db, stand.id))).toBe(true);
  });

  it("hides card after disconnect or when the farmer turns card off, and keeps history", async () => {
    const { db, stand, eggs } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await setCardOffered(db, stand.id, false);
    expect(cardReady(await getStandStripe(db, stand.id))).toBe(false);
    await setCardOffered(db, stand.id, true);
    await disconnectStripe(db, stand.id);
    expect(cardReady(await getStandStripe(db, stand.id))).toBe(false);
    expect((await invoiceByToken(db, inv.token))!.invoice.number).toBe(1);
  });

  it("runs with no Stripe env: card stays off", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    setStripeForTests(null);
    const db = await freshDb();
    const { stand } = await createStand(db, { name: "No Stripe", timeZone: "UTC", clientId: "c3" });
    expect((await stripeStatus(db, stand.id)).configured).toBe(false);
    expect(cardReady(await getStandStripe(db, stand.id))).toBe(false);
    await expect(startOnboarding(db, stand.id, "https://honorstand.test")).rejects.toThrow(
      /aren't set up/,
    );
  });
});

describe("direct-charge checkout", () => {
  it("creates a session on the connected account with no application fee", async () => {
    const { db, stand, eggs, stripe, accountId } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 2 }] });
    const started = await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    expect(started.url).toContain("https://checkout.stripe.test/");
    expect(stripe.lastCheckout?.accountId).toBe(accountId);
    expect(stripe.lastCheckout).not.toHaveProperty("application_fee_amount");
    expect(JSON.stringify(stripe.lastCheckout)).not.toContain("application_fee");
    expect(stripe.lastCheckout?.lines).toEqual([{ name: "Eggs", unitCents: 600, qty: 2 }]);
  });

  it("reuses an open session instead of creating a second one", async () => {
    const { db, stand, eggs, stripe } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    const a = await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const first = stripe.lastCheckout;
    const b = await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    expect(b.url).toBe(a.url);
    expect(stripe.lastCheckout).toBe(first);
    const rows = await db.query("select id from stripe_checkouts where invoice_id = $1", [inv.id]);
    expect(rows).toHaveLength(1);
  });

  it("does not offer card under the $0.50 minimum", async () => {
    expect(canOfferCard(49, true)).toBe(false);
    expect(canOfferCard(50, true)).toBe(true);
    expect(canOfferCard(0, true)).toBe(false);
  });

  it("expires an open session when the buyer cancels", async () => {
    const { db, stand, eggs, stripe } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    await expireOpenCheckouts(db, inv.id);
    await buyerCancel(db, inv.token);
    const sessions = (stripe as unknown as { _sessions: Map<string, { status: string }> })
      ._sessions;
    expect(sessions.get(sessionId)?.status).toBe("expired");
    expect((await invoiceByToken(db, inv.token))!.invoice.status).toBe("cancelled");
  });

  it("saves a customer on this stand only when the buyer opts in", async () => {
    const { db, stand, eggs, stripe } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    const started = await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: true,
      buyerKey: null,
    });
    expect(started.buyerKey).toBeTruthy();
    expect(stripe.lastCheckout?.saveCard).toBe(true);
    expect(stripe.lastCheckout?.customerId).toMatch(/^cus_test_/);
    const { stand: other } = await createStand(db, {
      name: "Other",
      timeZone: "UTC",
      clientId: "z",
    });
    const rows = await db.query("select stand_id from buyer_customers");
    expect(rows).toEqual([{ stand_id: stand.id }]);
    expect(await db.query("select * from buyer_customers where stand_id = $1", [other.id])).toEqual(
      [],
    );
  });
});

describe("webhook verification and confirmation", () => {
  const secret = "whsec_unit_test_secret";

  function signed(payload: object) {
    const raw = JSON.stringify(payload);
    const stripe = new Stripe("sk_test_webhook_verify_only");
    const header = stripe.webhooks.generateTestHeaderString({ payload: raw, secret });
    return { raw, header };
  }

  it("fails safe when STRIPE_WEBHOOK_SECRET is missing", () => {
    const prev = process.env.STRIPE_WEBHOOK_SECRET;
    const prevMock = process.env.STRIPE_MOCK;
    const prevE2e = process.env.E2E;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_MOCK;
    delete process.env.E2E;
    expect(webhookSecret()).toBeNull();
    if (prev !== undefined) process.env.STRIPE_WEBHOOK_SECRET = prev;
    if (prevMock !== undefined) process.env.STRIPE_MOCK = prevMock;
    if (prevE2e !== undefined) process.env.E2E = prevE2e;
  });

  it("webhook route returns 503 and does not crash when the secret is missing", async () => {
    const prev = process.env.STRIPE_WEBHOOK_SECRET;
    const prevMock = process.env.STRIPE_MOCK;
    const prevE2e = process.env.E2E;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_MOCK;
    delete process.env.E2E;
    const res = await stripeWebhook(
      new Request("https://honorstand.test/api/stripe/webhook", {
        method: "POST",
        body: "{}",
      }),
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/STRIPE_WEBHOOK_SECRET/);
    if (prev !== undefined) process.env.STRIPE_WEBHOOK_SECRET = prev;
    if (prevMock !== undefined) process.env.STRIPE_MOCK = prevMock;
    if (prevE2e !== undefined) process.env.E2E = prevE2e;
  });

  it("rejects a missing or bad signature", () => {
    const { raw } = signed({ id: "evt_1", type: "ping", livemode: false, data: { object: {} } });
    expect(() => constructWebhookEvent(raw, null, secret)).toThrow();
    expect(() => constructWebhookEvent(raw, "t=1,v1=nope", secret)).toThrow();
  });

  it("accepts a valid signature", () => {
    const payload = { id: "evt_ok", type: "ping", livemode: false, data: { object: {} } };
    const { raw, header } = signed(payload);
    expect(constructWebhookEvent(raw, header, secret).id).toBe("evt_ok");
  });

  it("marks a paid session Received and ignores a duplicate event", async () => {
    const { db, stand, eggs, accountId } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    const event = {
      id: "evt_paid_1",
      type: "checkout.session.completed",
      livemode: false,
      account: accountId,
      data: {
        object: {
          id: sessionId,
          payment_status: "paid",
          amount_total: 600,
          currency: "usd",
          payment_intent: "pi_1",
        },
      },
    };
    await handleStripeEvent(db, event);
    let got = (await invoiceByToken(db, inv.token))!.invoice;
    expect(got).toMatchObject({
      status: "received",
      method: "card",
      confirmedBy: "stripe",
      paidCents: 600,
    });
    await handleStripeEvent(db, event);
    got = (await invoiceByToken(db, inv.token))!.invoice;
    expect(got.status).toBe("received");
    const stock = await db.query<{ stock: number }>("select stock from products where id = $1", [
      eggs.id,
    ]);
    expect(stock[0]!.stock).toBe(9);
  });

  it("changes nothing when the event account does not match", async () => {
    const { db, stand, eggs } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    await handleStripeEvent(db, {
      id: "evt_wrong_acct",
      type: "checkout.session.completed",
      livemode: false,
      account: "acct_someone_else",
      data: {
        object: {
          id: sessionId,
          payment_status: "paid",
          amount_total: 600,
          currency: "usd",
        },
      },
    });
    expect((await invoiceByToken(db, inv.token))!.invoice.status).toBe("open");
  });

  it("flags an amount mismatch and does not mark Received", async () => {
    const { db, stand, eggs, accountId } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    const result = await confirmPaidSession(
      db,
      {
        id: sessionId,
        paymentStatus: "paid",
        amountTotal: 100,
        currency: "usd",
        paymentIntentId: null,
      },
      accountId,
    );
    expect(result).toEqual({ ok: false, reason: "amount" });
    expect((await invoiceByToken(db, inv.token))!.invoice.status).toBe("open");
    const row = await db.query<{ status: string }>("select status from stripe_checkouts");
    expect(row[0]!.status).toBe("amount_mismatch");
  });

  it("flags payment after cancel", async () => {
    const { db, stand, eggs, accountId } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    await buyerCancel(db, inv.token);
    const result = await confirmPaidSession(
      db,
      {
        id: sessionId,
        paymentStatus: "paid",
        amountTotal: 600,
        currency: "usd",
        paymentIntentId: null,
      },
      accountId,
    );
    expect(result).toEqual({ ok: false, reason: "cancelled" });
    expect(
      (await db.query<{ status: string }>("select status from stripe_checkouts"))[0]!.status,
    ).toBe("paid_after_cancel");
  });

  it("lets a Stripe confirmation override Not received, and a later webhook is a no-op", async () => {
    const { db, stand, eggs, accountId } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    await ownerSetStatus(db, stand.id, inv.id, "not_received");
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    await confirmPaidSession(
      db,
      {
        id: sessionId,
        paymentStatus: "paid",
        amountTotal: 600,
        currency: "usd",
        paymentIntentId: "pi_x",
      },
      accountId,
    );
    expect((await invoiceByToken(db, inv.token))!.invoice).toMatchObject({
      status: "received",
      confirmedBy: "stripe",
    });
    const again = await confirmPaidSession(
      db,
      {
        id: sessionId,
        paymentStatus: "paid",
        amountTotal: 600,
        currency: "usd",
        paymentIntentId: "pi_x",
      },
      accountId,
    );
    expect(again).toEqual({ ok: true, already: true });
  });

  it("ignores live-mode events", async () => {
    const { db, stand, eggs, accountId } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    await handleStripeEvent(db, {
      id: "evt_live",
      type: "checkout.session.completed",
      livemode: true,
      account: accountId,
      data: {
        object: { id: sessionId, payment_status: "paid", amount_total: 600, currency: "usd" },
      },
    });
    expect((await invoiceByToken(db, inv.token))!.invoice.status).toBe("open");
  });

  it("confirms from the return page when the webhook is late", async () => {
    const { db, stand, eggs, stripe } = await standWithCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await startCheckout(db, stand, inv, "https://honorstand.test", {
      saveCard: false,
      buyerKey: null,
    });
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from stripe_checkouts")
    )[0]!.session_id;
    const sessions = (
      stripe as unknown as { _sessions: Map<string, { paymentStatus: string; status: string }> }
    )._sessions;
    const s = sessions.get(sessionId)!;
    s.paymentStatus = "paid";
    s.status = "complete";
    await confirmFromReturn(db, inv.token, sessionId);
    expect((await invoiceByToken(db, inv.token))!.invoice.status).toBe("received");
  });
});

describe("daily tally", () => {
  it("matches expected, received, waiting, unclaimed, not received and shortfall", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, { name: "Tally Farm", timeZone: "UTC", clientId: "t" });
    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600 });
    const honey = await addProduct(db, stand.id, { name: "Honey", priceCents: 1200 });
    const payments = await updatePayments(db, stand.id, { venmo: "tally-farm", cash: true });
    const a = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 2 }] });
    const b = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    const c = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    const d = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    const e = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await buyerPaid(db, a.token, "venmo", payments);
    await ownerSetStatus(db, stand.id, a.id, "received");
    await buyerPaid(db, b.token, "cash", payments);
    await ownerSetStatus(db, stand.id, c.id, "not_received");
    await buyerCancel(db, e.token);
    const later = new Date(d.createdAt.getTime() + 3 * 3600_000);
    const invoices = [
      (await invoiceByToken(db, a.token))!.invoice,
      (await invoiceByToken(db, b.token))!.invoice,
      (await invoiceByToken(db, c.token))!.invoice,
      (await invoiceByToken(db, d.token))!.invoice,
      (await invoiceByToken(db, e.token))!.invoice,
    ];
    const t = dailyTally(invoices, { now: later });
    expect(t.expectedCents).toBe(1200 + 1200 + 600 + 1200);
    expect(t.receivedCents).toBe(1200);
    expect(t.waitingCents).toBe(1200);
    expect(t.notReceivedCents).toBe(600);
    expect(t.unclaimedCents).toBe(1200);
    expect(t.shortfallCents).toBe(4200 - 1200);
    expect(t.shortfallIfWaitingPaysCents).toBe(4200 - 1200 - 1200);
    expect(t.taken).toEqual([
      { name: "Eggs", qty: 3 },
      { name: "Honey", qty: 2 },
    ]);
    expect(t.receivedItems).toEqual([{ name: "Eggs", qty: 2 }]);
    expect(t.flags.map((f) => f.kind).sort()).toEqual(["unclaimed", "unconfirmed"]);
  });

  it("records an end-of-day count only for tracked products", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, { name: "Count Farm", timeZone: "UTC", clientId: "k" });
    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 10 });
    const honey = await addProduct(db, stand.id, { name: "Honey", priceCents: 1200 });
    await saveStockCounts(db, stand.id, {
      day: "2026-12-28",
      counts: [
        { productId: eggs.id, counted: 7 },
        { productId: honey.id, counted: 1 },
      ],
    });
    const rows = await stockCountsForDay(db, stand.id, "2026-12-28");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ productName: "Eggs", counted: 7, expected: 10, gap: 3 });
    const t = dailyTally([], {
      stockGaps: rows.map((r) => ({
        productName: r.productName,
        expected: r.expected,
        counted: r.counted,
      })),
    });
    expect(t.flags[0]?.kind).toBe("stock_gap");
  });

  it("adds confirmed_by and paid_amount to CSV without dropping old columns", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, { name: "Csv Farm", timeZone: "UTC", clientId: "v" });
    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600 });
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await ownerSetStatus(db, stand.id, inv.id, "received");
    const csv = salesCsv([(await invoiceByToken(db, inv.token))!.invoice], "UTC");
    expect(csv.split("\r\n")[0]).toBe(
      "invoice,date_time,status,method,item,qty,unit_price,line_total,invoice_total,confirmed_by,paid_amount",
    );
    expect(csv).toContain(",owner,6.00");
  });
});
