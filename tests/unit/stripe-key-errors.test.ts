import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isStripeConnectNotEnabled,
  isStripeKeyError,
  rethrowStripeError,
  setStripeForTests,
  STRIPE_CONNECT_OWNER_MESSAGE,
  STRIPE_KEY_BUYER_MESSAGE,
  STRIPE_KEY_OWNER_MESSAGE,
  StripeConnectNotEnabled,
  StripeKeyError,
  stripeMissingPermission,
  type StripePort,
} from "@/lib/stripe";
import { payCart, startCheckout } from "@/services/checkout";
import { createInvoice, invoiceByToken } from "@/services/invoices";
import { addProduct } from "@/services/products";
import { getStandStripe, refreshAccountStatus, startOnboarding } from "@/services/stand-stripe";
import { createStand, RateLimited, updatePayments } from "@/services/stands";
import { freshDb } from "./db";

const LEAKED_KEY = "fake-restricted-key-placeholder";

function permissionError() {
  return new Stripe.errors.StripePermissionError({
    message: `Permission denied. The provided key '${LEAKED_KEY}' does not have the required permissions. Enabling connected_account_write would allow this request to continue.`,
    type: "invalid_request_error",
    code: "more_permissions_required",
    statusCode: 403,
  });
}

function authError() {
  return new Stripe.errors.StripeAuthenticationError({
    message: `Invalid API Key provided: ${LEAKED_KEY}`,
    type: "invalid_request_error",
    statusCode: 401,
  });
}

function fakeStripe(fail?: () => never): StripePort {
  let n = 0;
  const accounts = new Map<
    string,
    { id: string; chargesEnabled: boolean; detailsSubmitted: boolean }
  >();
  return {
    async createStandardAccount() {
      fail?.();
      const a = { id: `acct_test_${++n}`, chargesEnabled: false, detailsSubmitted: false };
      accounts.set(a.id, a);
      return a;
    },
    async createAccountLink(accountId) {
      fail?.();
      return { url: `https://connect.stripe.test/onboard/${accountId}` };
    },
    async retrieveAccount(accountId) {
      fail?.();
      const a = accounts.get(accountId);
      if (!a) throw new Error("missing account");
      return a;
    },
    async createCustomer() {
      fail?.();
      return { id: `cus_test_${++n}` };
    },
    async createCheckoutSession(input) {
      fail?.();
      const amount = input.lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
      return {
        id: `cs_test_${++n}`,
        url: `https://checkout.stripe.test/${n}`,
        status: "open",
        paymentStatus: "unpaid",
        amountTotal: amount,
        currency: "usd",
        paymentIntentId: null,
        customerId: input.customerId ?? null,
      };
    },
    async retrieveCheckoutSession() {
      fail?.();
      throw new Error("missing session");
    },
    async expireCheckoutSession() {},
    async createRefund() {
      return { id: "re_test" };
    },
    constructEvent() {
      throw new Error("unused");
    },
  };
}

afterEach(() => {
  setStripeForTests(null);
  delete process.env.STRIPE_SECRET_KEY;
  vi.restoreAllMocks();
});

describe("Stripe key error classification", () => {
  it("recognizes StripePermissionError, more_permissions_required, and authentication errors", () => {
    expect(isStripeKeyError(permissionError())).toBe(true);
    expect(isStripeKeyError({ code: "more_permissions_required" })).toBe(true);
    expect(isStripeKeyError(authError())).toBe(true);
    expect(isStripeKeyError(new Error("network down"))).toBe(false);
    expect(isStripeKeyError({ type: "StripeCardError", statusCode: 402 })).toBe(false);
  });

  it("recognizes Connect-not-enabled platform errors", () => {
    const err = new Stripe.errors.StripeInvalidRequestError({
      message:
        "You can only create new accounts if you've signed up for Connect, which you can learn how to do at https://stripe.com/docs/connect.",
      type: "invalid_request_error",
      statusCode: 400,
    });
    expect(isStripeConnectNotEnabled(err)).toBe(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => rethrowStripeError(err)).toThrow(StripeConnectNotEnabled);
    expect(() => rethrowStripeError(err)).toThrow(STRIPE_CONNECT_OWNER_MESSAGE);
  });

  it("reads the missing permission name without treating a key as a permission", () => {
    expect(stripeMissingPermission(permissionError())).toBe("connected_account_write");
    expect(stripeMissingPermission(authError())).toBeNull();
  });

  it("logs code and permission, never the key or a stack, and throws a friendly owner error", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => rethrowStripeError(permissionError())).toThrow(StripeKeyError);
    expect(() => rethrowStripeError(permissionError())).toThrow(STRIPE_KEY_OWNER_MESSAGE);
    const logged = log.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("code=more_permissions_required");
    expect(logged).toContain("permission=connected_account_write");
    expect(logged).toContain("type=StripePermissionError");
    expect(logged).not.toContain(LEAKED_KEY);
    expect(logged).not.toMatch(/at\s+\S+\s+\(/);
  });

  it("maps a bad platform key to the same owner message", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => rethrowStripeError(authError())).toThrow(STRIPE_KEY_OWNER_MESSAGE);
    try {
      rethrowStripeError(authError());
    } catch (e) {
      expect(e).toBeInstanceOf(StripeKeyError);
      expect(String(e)).not.toContain(LEAKED_KEY);
    }
  });
});

describe("Connect onboarding and account status", () => {
  it("turns a permission error during Connect onboarding into a friendly owner error", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = await freshDb();
    setStripeForTests(
      fakeStripe(() => {
        throw permissionError();
      }),
    );
    const { stand } = await createStand(db, { name: "Key Farm", timeZone: "UTC", clientId: "k1" });
    await expect(startOnboarding(db, stand.id, "https://honorstand.test")).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof StripeKeyError &&
        e.message === STRIPE_KEY_OWNER_MESSAGE &&
        !e.message.includes(LEAKED_KEY),
    );
  });

  it("surfaces a permission error on account status reads instead of swallowing it", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = await freshDb();
    const stripe = fakeStripe();
    setStripeForTests(stripe);
    const { stand } = await createStand(db, {
      name: "Status Farm",
      timeZone: "UTC",
      clientId: "k2",
    });
    await startOnboarding(db, stand.id, "https://honorstand.test");
    expect(await getStandStripe(db, stand.id)).toBeTruthy();
    setStripeForTests(
      fakeStripe(() => {
        throw permissionError();
      }),
    );
    await expect(refreshAccountStatus(db, stand.id)).rejects.toBeInstanceOf(StripeKeyError);
  });

  it("still keeps the last known status when Stripe is merely unreachable", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    const db = await freshDb();
    setStripeForTests(fakeStripe());
    const { stand } = await createStand(db, {
      name: "Offline Farm",
      timeZone: "UTC",
      clientId: "k3",
    });
    await startOnboarding(db, stand.id, "https://honorstand.test");
    setStripeForTests(
      fakeStripe(() => {
        throw new Error("network down");
      }),
    );
    await expect(refreshAccountStatus(db, stand.id)).resolves.toMatchObject({ connected: true });
  });
});

describe("buyer checkout fallback", () => {
  async function standReadyForCard() {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    const db = await freshDb();
    const stripe = fakeStripe();
    setStripeForTests(stripe);
    const { stand } = await createStand(db, {
      name: "Pay Farm",
      timeZone: "UTC",
      clientId: "k4",
    });
    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 10 });
    await updatePayments(db, stand.id, { venmo: "pay-farm", cash: true });
    await startOnboarding(db, stand.id, "https://honorstand.test");
    const row = (await getStandStripe(db, stand.id))!;
    await db.query(
      "update stand_stripe set charges_enabled = true, details_submitted = true where stand_id = $1",
      [stand.id],
    );
    return { db, stand, eggs, accountId: row.accountId };
  }

  it("does not leak the owner permission message when Checkout session creation fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, stand, eggs } = await standReadyForCard();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    setStripeForTests(
      fakeStripe(() => {
        throw permissionError();
      }),
    );
    await expect(
      startCheckout(db, stand, inv, "https://honorstand.test", { saveCard: false, buyerKey: null }),
    ).rejects.toBeInstanceOf(StripeKeyError);
    expect(STRIPE_KEY_BUYER_MESSAGE).not.toMatch(/permission|Stripe key|admin/i);
    expect(STRIPE_KEY_BUYER_MESSAGE).not.toContain(LEAKED_KEY);
  });

  it("falls back to the invoice pay screen when one-step card checkout hits a key error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, stand, eggs } = await standReadyForCard();
    setStripeForTests(
      fakeStripe(() => {
        throw permissionError();
      }),
    );
    const result = await payCart(
      db,
      stand,
      { lines: [{ productId: eggs.id, qty: 1 }] },
      "https://honorstand.test",
      { saveCard: false, buyerKey: null },
    );
    expect(result.url).toBe(`/i/${result.token}`);
    expect(result.url).not.toContain("checkout.stripe");
    const found = await invoiceByToken(db, result.token);
    expect(found?.invoice.status).toBe("open");
    expect(found?.standId).toBe(stand.id);
  });
});

describe("Connect onboarding rate limit", () => {
  async function onboardStand() {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    const db = await freshDb();
    const { stand } = await createStand(db, {
      name: "Limit Farm",
      timeZone: "UTC",
      clientId: "lim",
    });
    return { db, stand };
  }

  async function onboardCount(db: Awaited<ReturnType<typeof freshDb>>, standId: string) {
    const rows = await db.query<{ n: number }>(
      "select count(*)::int as n from rate_events where bucket = $1",
      [`stripe-onboard:${standId}`],
    );
    return rows[0]!.n;
  }

  it("does not count failed onboarding attempts toward the hourly limit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, stand } = await onboardStand();
    setStripeForTests(
      fakeStripe(() => {
        throw permissionError();
      }),
    );
    for (let i = 0; i < 10; i++) {
      await expect(startOnboarding(db, stand.id, "https://honorstand.test")).rejects.toBeInstanceOf(
        StripeKeyError,
      );
    }
    expect(await onboardCount(db, stand.id)).toBe(0);
    setStripeForTests(fakeStripe());
    await expect(startOnboarding(db, stand.id, "https://honorstand.test")).resolves.toMatchObject({
      url: expect.stringContaining("https://connect.stripe.test/onboard/"),
    });
    expect(await onboardCount(db, stand.id)).toBe(1);
  });

  it("still rate-limits 10 successful Account Links in an hour", async () => {
    const { db, stand } = await onboardStand();
    setStripeForTests(fakeStripe());
    for (let i = 0; i < 10; i++) {
      await startOnboarding(db, stand.id, "https://honorstand.test");
    }
    expect(await onboardCount(db, stand.id)).toBe(10);
    await expect(startOnboarding(db, stand.id, "https://honorstand.test")).rejects.toBeInstanceOf(
      RateLimited,
    );
  });
});
