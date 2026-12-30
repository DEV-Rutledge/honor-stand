import "server-only";
import Stripe from "stripe";
import { SUPPORT_CONTACT_HINT } from "@/lib/support";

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
    super(`Card payments aren't set up on this copy of Honor Stand yet. ${SUPPORT_CONTACT_HINT}`);
  }
}

/** Owner-facing copy. Never include key values, Stripe messages, or stack traces. */
export const STRIPE_KEY_OWNER_MESSAGE = `Card payments can't be set up right now because this site's Stripe connection needs more permissions. ${SUPPORT_CONTACT_HINT}`;

/** Buyer-facing copy when card checkout fails for a platform key problem. */
export const STRIPE_KEY_BUYER_MESSAGE =
  "Card payment isn't available right now. You can pay another way below.";

/** Owner-facing copy when the platform Stripe account has not turned on Connect. */
export const STRIPE_CONNECT_OWNER_MESSAGE = `Card payments can't be set up right now because Stripe Connect isn't turned on for this site's Stripe account. ${SUPPORT_CONTACT_HINT}`;

/**
 * Platform Stripe key is missing permissions or cannot authenticate.
 * Distinct from the SDK's StripeConnectionError (network failures).
 */
export class StripeKeyError extends Error {
  constructor() {
    super(STRIPE_KEY_OWNER_MESSAGE);
    this.name = "StripeKeyError";
  }
}

export class StripeConnectNotEnabled extends Error {
  constructor() {
    super(STRIPE_CONNECT_OWNER_MESSAGE);
    this.name = "StripeConnectNotEnabled";
  }
}

export function isOwnerStripeSetupError(
  e: unknown,
): e is StripeKeyError | StripeNotConfigured | StripeConnectNotEnabled {
  return (
    e instanceof StripeKeyError ||
    e instanceof StripeNotConfigured ||
    e instanceof StripeConnectNotEnabled
  );
}

type StripeLikeError = {
  type?: unknown;
  code?: unknown;
  statusCode?: unknown;
  message?: unknown;
  raw?: { code?: unknown; message?: unknown; type?: unknown };
};

const KEY_ERROR_TYPES = new Set(["StripePermissionError", "StripeAuthenticationError"]);
const KEY_ERROR_CODES = new Set([
  "more_permissions_required",
  "api_key_expired",
  "secret_key_required",
]);

function asStripeLike(e: unknown): StripeLikeError | null {
  return e && typeof e === "object" ? (e as StripeLikeError) : null;
}

function stripeErrorField(e: StripeLikeError, key: "type" | "code"): string {
  const direct = e[key];
  if (typeof direct === "string" && direct) return direct;
  const raw = e.raw?.[key];
  return typeof raw === "string" ? raw : "";
}

/** True for restricted-key permission failures and bad/missing platform keys. */
export function isStripeKeyError(e: unknown): boolean {
  if (e instanceof StripeKeyError) return true;
  const err = asStripeLike(e);
  if (!err) return false;
  const type = stripeErrorField(err, "type");
  const code = stripeErrorField(err, "code");
  if (KEY_ERROR_TYPES.has(type) || KEY_ERROR_CODES.has(code)) return true;
  if (err.statusCode === 401 || err.statusCode === 403) return true;
  return false;
}

const CONNECT_NOT_ENABLED =
  /signed up for Connect|Connect is not enabled|enable Connect|platform profile for Connect/i;

/** True when Stripe says the platform account has not turned on Connect. */
export function isStripeConnectNotEnabled(e: unknown): boolean {
  if (e instanceof StripeConnectNotEnabled) return true;
  const err = asStripeLike(e);
  if (!err) return false;
  const message = typeof err.message === "string" ? err.message : "";
  const rawMessage = typeof err.raw?.message === "string" ? err.raw.message : "";
  return CONNECT_NOT_ENABLED.test(`${message} ${rawMessage}`);
}

const PERMISSION_NAME = /\b((?:rak_)?[a-z][a-z0-9]*(?:_[a-z0-9]+)*_(?:read|write))\b/;

/** Missing permission name from a Stripe error, if the API included one. Never a key. */
export function stripeMissingPermission(e: unknown): string | null {
  const err = asStripeLike(e);
  if (!err) return null;
  const message = typeof err.message === "string" ? err.message : "";
  const rawMessage = typeof err.raw?.message === "string" ? err.raw.message : "";
  const match = `${message} ${rawMessage}`.match(PERMISSION_NAME);
  return match?.[1] ?? null;
}

function logStripeKeyError(e: unknown) {
  const err = asStripeLike(e);
  const type = err ? stripeErrorField(err, "type") || "unknown" : "unknown";
  const code = err ? stripeErrorField(err, "code") || "unknown" : "unknown";
  const permission = stripeMissingPermission(e) ?? "unknown";
  console.error(`Stripe key error: type=${type} code=${code} permission=${permission}`);
}

function logStripeConnectError(e: unknown) {
  const err = asStripeLike(e);
  const type = err ? stripeErrorField(err, "type") || "unknown" : "unknown";
  const code = err ? stripeErrorField(err, "code") || "unknown" : "unknown";
  console.error(`Stripe Connect setup error: type=${type} code=${code}`);
}

/** Convert Stripe permission/auth/Connect-setup failures into owner-safe errors. */
export function rethrowStripeError(e: unknown): never {
  if (isOwnerStripeSetupError(e)) throw e;
  if (isStripeKeyError(e)) {
    logStripeKeyError(e);
    throw new StripeKeyError();
  }
  if (isStripeConnectNotEnabled(e)) {
    logStripeConnectError(e);
    throw new StripeConnectNotEnabled();
  }
  throw e;
}

function wrapStripePort(port: StripePort): StripePort {
  const wrap =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await fn(...args);
      } catch (e) {
        rethrowStripeError(e);
      }
    };
  return {
    createStandardAccount: wrap(port.createStandardAccount.bind(port)),
    createAccountLink: wrap(port.createAccountLink.bind(port)),
    retrieveAccount: wrap(port.retrieveAccount.bind(port)),
    createCustomer: wrap(port.createCustomer.bind(port)),
    createCheckoutSession: wrap(port.createCheckoutSession.bind(port)),
    retrieveCheckoutSession: wrap(port.retrieveCheckoutSession.bind(port)),
    expireCheckoutSession: wrap(port.expireCheckoutSession.bind(port)),
    createRefund: wrap(port.createRefund.bind(port)),
    constructEvent: port.constructEvent.bind(port),
  };
}

export type ConnectedAccount = {
  id: string;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
};

export type CheckoutLine = { name: string; unitCents: number; qty: number };

export type CheckoutSessionInput = {
  accountId: string;
  invoiceId?: string;
  standId: string;
  invoiceNumber?: number;
  lines: CheckoutLine[];
  successUrl: string;
  cancelUrl: string;
  expiresAt: number;
  customerId?: string;
  saveCard: boolean;
  idempotencyKey: string;
  kind?: "invoice" | "preorder";
  preorderOrderId?: string;
  paymentKind?: "full" | "deposit" | "balance";
  customerEmail?: string;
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
  createRefund(
    accountId: string,
    paymentIntentId: string,
    amountCents: number,
    idempotencyKey: string,
  ): Promise<{ id: string }>;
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
        // Permission/auth failures are not a missing `type=standard` capability.
        if (isStripeKeyError(e)) throw e;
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
      const preorder = input.kind === "preorder";
      const metadata: Record<string, string> = preorder
        ? {
            kind: "preorder",
            stand_id: input.standId,
            preorder_order_id: input.preorderOrderId ?? "",
            payment_kind: input.paymentKind ?? "full",
          }
        : {
            stand_id: input.standId,
            invoice_id: input.invoiceId ?? "",
            invoice_number: String(input.invoiceNumber ?? ""),
          };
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
        client_reference_id: preorder ? input.preorderOrderId : input.invoiceId,
        metadata,
        payment_intent_data: { metadata },
        // Filter dynamic methods to card (wallets ride on card) and Link.
        // stripe 23.4.0 / API 2026-12-16.endive accepts this; payment_method_types is gone.
        allowed_payment_method_types: ["card", "link"],
      };
      if (input.customerId) params.customer = input.customerId;
      else {
        if (input.customerEmail) params.customer_email = input.customerEmail;
        if (input.saveCard) params.customer_creation = "always";
      }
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
    async createRefund(accountId, paymentIntentId, amountCents, idempotencyKey) {
      const refund = await stripe.refunds.create(
        { payment_intent: paymentIntentId, amount: amountCents },
        { stripeAccount: accountId, idempotencyKey },
      );
      return { id: refund.id };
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
  if (g.__honorStandStripe) return wrapStripePort(g.__honorStandStripe);
  if (stripeMockEnabled()) {
    const { mockStripePort } = await import("./stripe-mock");
    g.__honorStandStripe = mockStripePort();
    return wrapStripePort(g.__honorStandStripe);
  }
  if (!stripeConfigured()) throw new StripeNotConfigured();
  g.__honorStandStripe = realPort();
  return wrapStripePort(g.__honorStandStripe);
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
