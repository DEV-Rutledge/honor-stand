import { afterEach, describe, expect, it } from "vitest";
import { setStripeForTests, type StripePort } from "@/lib/stripe";
import {
  preordersGloballyEnabled,
  preordersLiveForStand,
} from "@/lib/preorder-flag";
import { addProduct } from "@/services/products";
import {
  confirmPreorderSession,
  reserveAndCheckout,
} from "@/services/preorder-checkout";
import {
  balanceFromWeight,
  createHold,
  itemAvailability,
  listItems,
  markPickedUp,
  orderByToken,
  preordersCsv,
  publicCatalog,
  releaseExpiredHolds,
  saveItem,
  saveWindow,
  SoldOut,
} from "@/services/preorders";
import { refreshAccountStatus, getStandStripe, startOnboarding } from "@/services/stand-stripe";
import { createStand, setPreordersEnabled, standById } from "@/services/stands";
import { handleStripeEvent } from "@/services/webhook";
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
        id: `cs_pre_${++n}`,
        url: `https://checkout.stripe.test/pre/${n}`,
        status: "open",
        paymentStatus: "unpaid",
        amountTotal: amount,
        currency: "usd",
        paymentIntentId: `pi_pre_${n}` as string | null,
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
      return { id: "re_pre" };
    },
    constructEvent() {
      throw new Error("unused");
    },
  };
  (port as unknown as { _accounts: typeof accounts })._accounts = accounts;
  return port;
}

async function readyStand() {
  process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
  process.env.PREORDERS_ENABLED = "1";
  const db = await freshDb();
  const stripe = fakeStripe();
  setStripeForTests(stripe);
  const { stand } = await createStand(db, {
    name: "Egg Farm",
    timeZone: "America/Chicago",
    clientId: "pre",
  });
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
  await setPreordersEnabled(db, stand.id, true);
  const live = (await standById(db, stand.id))!;
  return { db, stand: live, stripe, accountId: row.accountId };
}

afterEach(() => {
  setStripeForTests(null);
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.PREORDERS_ENABLED;
});

describe("preorder flags", () => {
  it("stays off unless PREORDERS_ENABLED is set", () => {
    delete process.env.PREORDERS_ENABLED;
    expect(preordersGloballyEnabled()).toBe(false);
    expect(preordersLiveForStand({ preordersEnabled: true, isDemo: false })).toBe(false);
  });

  it("needs both the kill-switch and the per-stand unlock, and never opens the demo stand", () => {
    process.env.PREORDERS_ENABLED = "1";
    expect(preordersLiveForStand({ preordersEnabled: false, isDemo: false })).toBe(false);
    expect(preordersLiveForStand({ preordersEnabled: true, isDemo: true })).toBe(false);
    expect(preordersLiveForStand({ preordersEnabled: true, isDemo: false })).toBe(true);
  });
});

describe("holds, checkout and webhook", () => {
  async function eggsSetup() {
    const ctx = await readyStand();
    const start = new Date(Date.now() + 86400_000).toISOString();
    const end = new Date(Date.now() + 90000_000).toISOString();
    const window = await saveWindow(ctx.db, ctx.stand.id, {
      startsAt: start,
      endsAt: end,
      place: "At the stand",
      capacity: 2,
    });
    const item = await saveItem(ctx.db, ctx.stand.id, {
      name: "Eggs, dozen",
      category: "eggs",
      priceType: "fixed",
      priceCents: 600,
      qtyOffered: 1,
      windowIds: [window.id],
      open: true,
    });
    return { ...ctx, window, item };
  }

  it("creates a direct-charge Checkout with no application fee", async () => {
    const { db, stand, stripe, accountId, window, item } = await eggsSetup();
    const started = await reserveAndCheckout(
      db,
      stand,
      {
        itemId: item.id,
        qty: 1,
        windowId: window.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    expect(started.url).toContain("https://checkout.stripe.test/pre/");
    expect(stripe.lastCheckout?.accountId).toBe(accountId);
    expect(stripe.lastCheckout?.kind).toBe("preorder");
    expect(stripe.lastCheckout?.paymentKind).toBe("full");
    expect(JSON.stringify(stripe.lastCheckout)).not.toContain("application_fee");
    expect(stripe.lastCheckout).not.toHaveProperty("application_fee_amount");
  });

  it("lets only one buyer hold the last unit", async () => {
    const { db, stand, window, item } = await eggsSetup();
    const body = {
      itemId: item.id,
      qty: 1,
      windowId: window.id,
      buyerName: "Pat",
      buyerEmail: "pat@example.test",
    };
    const results = await Promise.allSettled([
      createHold(db, stand, body),
      createHold(db, stand, { ...body, buyerName: "Sam", buyerEmail: "sam@example.test" }),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const sold = results.filter(
      (r) => r.status === "rejected" && r.reason instanceof SoldOut,
    );
    expect(ok).toHaveLength(1);
    expect(sold.length + ok.length).toBe(2);
    expect(await itemAvailability(db, stand.id, item)).toBe(0);
  });

  it("confirms a paid session from the webhook and ignores a duplicate", async () => {
    const { db, stand, accountId, window, item } = await eggsSetup();
    const started = await reserveAndCheckout(
      db,
      stand,
      {
        itemId: item.id,
        qty: 1,
        windowId: window.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from preorder_checkouts")
    )[0]!.session_id;
    const event = {
      id: "evt_pre_paid",
      type: "checkout.session.completed",
      livemode: false,
      account: accountId,
      data: {
        object: {
          id: sessionId,
          payment_status: "paid",
          amount_total: 600,
          currency: "usd",
          payment_intent: "pi_pre_1",
        },
      },
    };
    await handleStripeEvent(db, event);
    let order = (await orderByToken(db, started.token))!.order;
    expect(order.status).toBe("reserved");
    expect(order.paidCents).toBe(600);
    await handleStripeEvent(db, event);
    order = (await orderByToken(db, started.token))!.order;
    expect(order.status).toBe("reserved");
  });

  it("releases a hold when Checkout expires", async () => {
    const { db, stand, accountId, window, item } = await eggsSetup();
    await reserveAndCheckout(
      db,
      stand,
      {
        itemId: item.id,
        qty: 1,
        windowId: window.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from preorder_checkouts")
    )[0]!.session_id;
    await handleStripeEvent(db, {
      id: "evt_pre_exp",
      type: "checkout.session.expired",
      livemode: false,
      account: accountId,
      data: { object: { id: sessionId } },
    });
    expect(await itemAvailability(db, stand.id, item)).toBe(1);
  });

  it("flags a payment that lands after the hold was released", async () => {
    const { db, stand, accountId, window, item } = await eggsSetup();
    const started = await reserveAndCheckout(
      db,
      stand,
      {
        itemId: item.id,
        qty: 1,
        windowId: window.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from preorder_checkouts")
    )[0]!.session_id;
    await db.query("update preorder_orders set status = 'expired', hold_expires_at = now() - interval '1 hour'");
    await saveItem(db, stand.id, {
      name: "Eggs, dozen",
      category: "eggs",
      priceType: "fixed",
      priceCents: 600,
      qtyOffered: 0,
      windowIds: [window.id],
      open: true,
    }, item.id);
    const result = await confirmPreorderSession(
      db,
      {
        id: sessionId,
        paymentStatus: "paid",
        amountTotal: 600,
        currency: "usd",
        paymentIntentId: "pi_late",
      },
      accountId,
    );
    expect(result.ok).toBe(false);
    expect((await orderByToken(db, started.token))!.order.status).toBe("paid_after_release");
  });

  it("charges only the deposit on a deposit item", async () => {
    const { db, stand, stripe, window } = await eggsSetup();
    const hog = await saveItem(db, stand.id, {
      name: "Half hog",
      category: "meat",
      priceType: "deposit",
      priceCents: 10000,
      pricePerLbCents: 400,
      qtyOffered: 2,
      windowIds: [window.id],
      open: true,
      complianceAck: true,
    });
    await reserveAndCheckout(
      db,
      stand,
      {
        itemId: hog.id,
        qty: 1,
        windowId: window.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    expect(stripe.lastCheckout?.paymentKind).toBe("deposit");
    expect(stripe.lastCheckout?.lines[0]?.unitCents).toBe(10000);
  });

  it("refuses pickup of an unpaid hold and accepts a reserved code", async () => {
    const { db, stand, accountId, window, item } = await eggsSetup();
    const started = await reserveAndCheckout(
      db,
      stand,
      {
        itemId: item.id,
        qty: 1,
        windowId: window.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    const held = (await orderByToken(db, started.token))!.order;
    await expect(markPickedUp(db, stand.id, held.id)).rejects.toThrow(/isn't paid/);
    const sessionId = (
      await db.query<{ session_id: string }>("select session_id from preorder_checkouts")
    )[0]!.session_id;
    await handleStripeEvent(db, {
      id: "evt_pick",
      type: "checkout.session.completed",
      livemode: false,
      account: accountId,
      data: {
        object: {
          id: sessionId,
          payment_status: "paid",
          amount_total: 600,
          currency: "usd",
          payment_intent: "pi_pick",
        },
      },
    });
    const picked = await markPickedUp(db, stand.id, held.id);
    expect(picked.status).toBe("picked_up");
  });

  it("keeps buyer email off the public catalog", async () => {
    const { db, stand, window, item } = await eggsSetup();
    await createHold(db, stand, {
      itemId: item.id,
      qty: 1,
      windowId: window.id,
      buyerName: "Pat",
      buyerEmail: "secret-buyer@example.test",
    });
    const catalog = await publicCatalog(db, stand);
    expect(JSON.stringify(catalog)).not.toContain("secret-buyer@example.test");
  });

  it("requires the meat acknowledgement before opening", async () => {
    const { db, stand, window } = await eggsSetup();
    await expect(
      saveItem(db, stand.id, {
        name: "Half hog",
        category: "meat",
        priceType: "deposit",
        priceCents: 10000,
        pricePerLbCents: 400,
        qtyOffered: 1,
        windowIds: [window.id],
        open: true,
        complianceAck: false,
      }),
    ).rejects.toThrow(/acknowledgement/);
  });

  it("does not list items when the stand is not unlocked", async () => {
    const { db, stand } = await eggsSetup();
    await setPreordersEnabled(db, stand.id, false);
    const locked = (await standById(db, stand.id))!;
    expect(await publicCatalog(db, locked)).toEqual([]);
    expect((await listItems(db, stand.id)).length).toBeGreaterThan(0);
  });

  it("protects CSV cells that look like formulas", async () => {
    const csv = preordersCsv(
      [
        {
          id: "1",
          standId: "s",
          number: 1,
          token: "t",
          pickupCode: "ABC123",
          windowId: "w",
          buyerName: "=1+1",
          buyerEmail: null,
          buyerPhone: null,
          buyerNote: "",
          status: "reserved",
          dueNowCents: 600,
          paidCents: 600,
          deposit: false,
          finalWeightLb: null,
          finalPriceCents: null,
          balanceCents: null,
          balanceStatus: "not_due",
          source: "buyer",
          confirmedBy: "stripe",
          holdExpiresAt: null,
          cancelRequestedAt: null,
          cancelReason: null,
          pickedUpAt: null,
          stockReturned: false,
          createdAt: new Date(),
          lines: [{ itemId: "i", name: "Eggs", qty: 1, unitCents: 600 }],
        },
      ],
      "UTC",
    );
    expect(csv).toContain("'=1+1");
  });

  it("computes a hanging-weight balance", () => {
    expect(balanceFromWeight(80.5, 400, 10000)).toEqual({
      finalPriceCents: 32200,
      balanceCents: 22200,
      overpaid: false,
    });
  });

  it("lazy-cleans holds after the grace window", async () => {
    const { db, stand, window, item } = await eggsSetup();
    const order = await createHold(db, stand, {
      itemId: item.id,
      qty: 1,
      windowId: window.id,
      buyerName: "Pat",
      buyerEmail: "pat@example.test",
    });
    await db.query(
      "update preorder_orders set hold_expires_at = now() - interval '10 minutes' where id = $1",
      [order.id],
    );
    await releaseExpiredHolds(db, stand.id);
    expect((await orderByToken(db, order.token))!.order.status).toBe("expired");
    expect(await itemAvailability(db, stand.id, item)).toBe(1);
  });
});

describe("shared stand stock", () => {
  it("counts reserved preorder quantity against a linked product", async () => {
    const { db, stand } = await readyStand();
    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 10 });
    const window = await saveWindow(db, stand.id, {
      startsAt: new Date(Date.now() + 86400_000).toISOString(),
      endsAt: new Date(Date.now() + 90000_000).toISOString(),
      place: "At the stand",
      capacity: 5,
    });
    const item = await saveItem(db, stand.id, {
      name: "Eggs, dozen",
      category: "eggs",
      priceType: "fixed",
      priceCents: 600,
      qtyOffered: 4,
      productId: eggs.id,
      windowIds: [window.id],
      open: true,
    });
    await createHold(db, stand, {
      itemId: item.id,
      qty: 2,
      windowId: window.id,
      buyerName: "Pat",
      buyerEmail: "pat@example.test",
    });
    const { reservedForProduct } = await import("@/services/preorders");
    expect(await reservedForProduct(db, stand.id, eggs.id)).toBe(2);
  });
});
