import "server-only";
import Stripe from "stripe";

/** Card checkout is hidden unless a test-mode secret is set, or the e2e mock is on. */
export function stripeConfigured(): boolean {
  if (stripeMockEnabled()) return true;
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  return key.startsWith("sk_test_") || key.startsWith("rk_test_");
}

export function stripeMockEnabled(): boolean {
  return process.env.STRIPE_MOCK === "1" && process.env.E2E === "1";
}

export function webhookSecret(): string | null {
  const s = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  return s.length > 0 ? s : stripeMockEnabled() ? "whsec_e2e_mock_honor_stand" : null;
}

export class StripeNotConfigured extends Error {
  constructor() {
    super("Card payments aren't set up on this copy of Honor Stand yet.");
  }
}

export type ConnectedAccount = {
  id: string;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
};

export type CheckoutLine = { name: string; unitCents: number; qty: number };

export type CheckoutSessionInput = {
  accountId: string;
  invoiceId: string;
  standId: string;
  invoiceNumber: number;
  lines: CheckoutLine[];
  successUrl: string;
  cancelUrl: string;
  expiresAt: number;
  customerId?: string;
  saveCard: boolean;
  idempotencyKey: string;
};

export type CheckoutSessionView = {
  id: string;
  url: string | null;
  status: string | null;
  paymentStatus: string | null;
  amountTotal: number | null;
  currency: string | null;
  paymentIntentId: string | null;
  customerId: string | null;
};

export type StripeEventLike = {
  id: string;
  type: string;
  livemode: boolean;
  account?: string;
  data: { object: Record<string, unknown> };
};

export interface StripePort {
  createStandardAccount(): Promise<ConnectedAccount>;
  createAccountLink(
    accountId: string,
    refreshUrl: string,
    returnUrl: string,
  ): Promise<{ url: string }>;
  retrieveAccount(accountId: string): Promise<ConnectedAccount>;
  createCustomer(accountId: string): Promise<{ id: string }>;
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionView>;
  retrieveCheckoutSession(accountId: string, sessionId: string): Promise<CheckoutSessionView>;
  expireCheckoutSession(accountId: string, sessionId: string): Promise<void>;
  constructEvent(rawBody: string, signature: string, secret: string): StripeEventLike;
}

function liveKeyRejected(key: string): boolean {
  return key.startsWith("sk_live_") || key.startsWith("rk_live_") || key.startsWith("pk_live_");
}

function secretKey(): string {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  if (!key || liveKeyRejected(key) || !(key.startsWith("sk_test_") || key.startsWith("rk_test_"))) {
    throw new StripeNotConfigured();
  }
  return key;
}

function asAccount(a: Stripe.Account): ConnectedAccount {
  return {
    id: a.id,
    chargesEnabled: !!a.charges_enabled,
    detailsSubmitted: !!a.details_submitted,
  };
}

function asSession(s: Stripe.Checkout.Session): CheckoutSessionView {
  const pi = s.payment_intent;
  const customer = s.customer;
  return {
    id: s.id,
    url: s.url,
    status: s.status,
    paymentStatus: s.payment_status,
    amountTotal: s.amount_total,
    currency: s.currency,
    paymentIntentId: typeof pi === "string" ? pi : (pi?.id ?? null),
    customerId: typeof customer === "string" ? customer : (customer?.id ?? null),
  };
}

function realPort(): StripePort {
  const stripe = new Stripe(secretKey());
  return {
    async createStandardAccount() {
      try {
        return asAccount(await stripe.accounts.create({ type: "standard" }));
      } catch (e) {
        // New platforms may not offer type=standard; this is the Standard-equivalent controller.
        const msg = e instanceof Error ? e.message : "";
        if (!/standard|type/i.test(msg)) throw e;
        return asAccount(
          await stripe.accounts.create({
            controller: {
              stripe_dashboard: { type: "full" },
              fees: { payer: "account" },
              losses: { payments: "stripe" },
            },
          }),
        );
      }
    },
    async createAccountLink(accountId, refreshUrl, returnUrl) {
      const link = await stripe.accountLinks.create({
        account: accountId,
        refresh_url: refreshUrl,
        return_url: returnUrl,
        type: "account_onboarding",
      });
      return { url: link.url };
    },
    async retrieveAccount(accountId) {
      return asAccount(await stripe.accounts.retrieve(accountId));
    },
    async createCustomer(accountId) {
      const c = await stripe.customers.create({}, { stripeAccount: accountId });
      return { id: c.id };
    },
    async createCheckoutSession(input) {
      const params: Stripe.Checkout.SessionCreateParams = {
        mode: "payment",
        line_items: input.lines.map((l) => ({
          quantity: l.qty,
          price_data: {
            currency: "usd",
            unit_amount: l.unitCents,
            product_data: { name: l.name },
          },
        })),
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        expires_at: input.expiresAt,
        client_reference_id: input.invoiceId,
        metadata: {
          stand_id: input.standId,
          invoice_id: input.invoiceId,
          invoice_number: String(input.invoiceNumber),
        },
        payment_intent_data: {
          metadata: {
            stand_id: input.standId,
            invoice_id: input.invoiceId,
            invoice_number: String(input.invoiceNumber),
          },
        },
        // Filter dynamic methods to card (wallets ride on card) and Link.
        // stripe 23.4.0 / API 2026-12-16.endive accepts this; payment_method_types is gone.
        allowed_payment_method_types: ["card", "link"],
      };
      if (input.customerId) params.customer = input.customerId;
      else if (input.saveCard) params.customer_creation = "always";
      if (input.saveCard) {
        params.saved_payment_method_options = { payment_method_save: "enabled" };
      }
      const session = await stripe.checkout.sessions.create(params, {
        stripeAccount: input.accountId,
        idempotencyKey: input.idempotencyKey,
      });
      return asSession(session);
    },
    async retrieveCheckoutSession(accountId, sessionId) {
      return asSession(
        await stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount: accountId }),
      );
    },
    async expireCheckoutSession(accountId, sessionId) {
      try {
        await stripe.checkout.sessions.expire(sessionId, {}, { stripeAccount: accountId });
      } catch {
        // Already expired or completed: nothing left to close.
      }
    },
    constructEvent(rawBody, signature, secret) {
      const event = stripe.webhooks.constructEvent(rawBody, signature, secret);
      return {
        id: event.id,
        type: event.type,
        livemode: event.livemode,
        account: event.account,
        data: { object: event.data.object as unknown as Record<string, unknown> },
      };
    },
  };
}

const g = globalThis as unknown as { __honorStandStripe?: StripePort };

export function setStripeForTests(port: StripePort | null) {
  g.__honorStandStripe = port ?? undefined;
}

export async function getStripe(): Promise<StripePort> {
  if (g.__honorStandStripe) return g.__honorStandStripe;
  if (stripeMockEnabled()) {
    const { mockStripePort } = await import("./stripe-mock");
    g.__honorStandStripe = mockStripePort();
    return g.__honorStandStripe;
  }
  if (!stripeConfigured()) throw new StripeNotConfigured();
  g.__honorStandStripe = realPort();
  return g.__honorStandStripe;
}

/** Local HMAC check. Does not call Stripe's API. */
export function constructWebhookEvent(
  rawBody: string,
  signature: string | null,
  secret: string,
): StripeEventLike {
  if (!signature) throw new Error("missing signature");
  const stripe = new Stripe(
    process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_")
      ? process.env.STRIPE_SECRET_KEY
      : "sk_test_webhook_verify_only",
  );
  const event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  return {
    id: event.id,
    type: event.type,
    livemode: event.livemode,
    account: event.account,
    data: { object: event.data.object as unknown as Record<string, unknown> },
  };
}
