import { afterEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();

vi.mock("stripe", () => {
  class Stripe {
    checkout = {
      sessions: {
        create,
        retrieve: vi.fn(),
        expire: vi.fn(),
      },
    };
    accounts = { create: vi.fn(), retrieve: vi.fn() };
    accountLinks = { create: vi.fn() };
    customers = { create: vi.fn() };
    webhooks = { constructEvent: vi.fn() };
  }
  return { default: Stripe };
});

describe("Checkout Session payment methods", () => {
  afterEach(() => {
    create.mockReset();
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("sends allowed_payment_method_types card and link on the real Stripe port", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit_honor_stand";
    create.mockResolvedValue({
      id: "cs_test_unit",
      url: "https://checkout.stripe.test/c/pay/cs_test_unit",
      status: "open",
      payment_status: "unpaid",
      amount_total: 600,
      currency: "usd",
      payment_intent: null,
      customer: null,
    });

    const { getStripe, setStripeForTests } = await import("@/lib/stripe");
    setStripeForTests(null);
    const stripe = await getStripe();
    await stripe.createCheckoutSession({
      accountId: "acct_test_unit",
      invoiceId: "11111111-1111-4111-8111-111111111111",
      standId: "22222222-2222-4222-8222-222222222222",
      invoiceNumber: 1,
      lines: [{ name: "Eggs (dozen)", unitCents: 600, qty: 1 }],
      successUrl: "https://honorstand.test/i/token?paid=1",
      cancelUrl: "https://honorstand.test/i/token?canceled=1",
      expiresAt: Math.floor(Date.now() / 1000) + 1800,
      saveCard: false,
      idempotencyKey: "hs-checkout-unit-1",
    });

    expect(create).toHaveBeenCalledTimes(1);
    const [params, opts] = create.mock.calls[0]!;
    expect(params.allowed_payment_method_types).toEqual(["card", "link"]);
    expect(params).not.toHaveProperty("payment_method_types");
    expect(opts).toMatchObject({
      stripeAccount: "acct_test_unit",
      idempotencyKey: "hs-checkout-unit-1",
    });
    setStripeForTests(null);
  });
});
