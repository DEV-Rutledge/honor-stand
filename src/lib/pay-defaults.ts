/**
 * Agreed defaults (relayed from Ryan, Dec 28). Change a value here, or override it with the
 * matching env var, without hunting through checkout, webhook, or payments UI code.
 *
 * PAY_SAVE_CARD=0|1
 * PAY_CHECKOUT_EXPIRES_MINUTES=30
 * PAY_STRIPE_OVERRIDES_NOT_RECEIVED=0|1
 * PAY_CARD_TOGGLE=0|1
 */
function envFlag(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return v === "1" || v.toLowerCase() === "true" || v.toLowerCase() === "yes";
}

function envInt(name: string, fallback: number, min: number, max: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export const PAY_DEFAULTS = {
  /** Stripe Link stays on in Checkout. When true, buyers also see "Save my card for next time". */
  saveCardEnabled: envFlag("PAY_SAVE_CARD", true),
  /** Stripe's minimum Checkout Session lifetime is 30 minutes. */
  checkoutExpiresMinutes: envInt("PAY_CHECKOUT_EXPIRES_MINUTES", 30, 30, 24 * 60),
  /** A verified card payment marks the invoice Received even if the owner had tapped Not received. */
  stripeOverridesNotReceived: envFlag("PAY_STRIPE_OVERRIDES_NOT_RECEIVED", true),
  /** When true, a connected farmer can hide card checkout without disconnecting Stripe. */
  cardToggleEnabled: envFlag("PAY_CARD_TOGGLE", true),
} as const;

/** Stripe's minimum card charge in USD. Totals below this (or $0) never offer card. */
export const CARD_MINIMUM_CENTS = 50;
