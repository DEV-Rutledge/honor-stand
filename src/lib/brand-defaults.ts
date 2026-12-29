/**
 * Unconfirmed branding defaults (spec §15). Change a value here without hunting
 * through buyer pages, the owner chrome, or the sign renderer.
 *
 * Ryan has not confirmed these yet. The PR lists them.
 */
export const BRAND_DEFAULTS = {
  /**
   * Owner app chrome stays the current Rutledge Prism look. Farmer branding
   * applies to buyer-facing pages, the receipt, the printed sign, and a light
   * touch on the daily tally.
   */
  ownerAppKeepsCurrentLook: true,
  /** Small "powered by Honor Stand" credit on the buyer page, receipt and sign. */
  poweredByAlwaysShows: true,
  /**
   * Stands whose farmer has not saved branding keep today's Prism look.
   * Applies to stands that already existed and to stands created after this ships.
   */
  unsavedStandsKeepCurrentLook: true,
} as const;

/** Farm-stand platform colors used once a farmer saves branding (or resets). */
export const FARM = {
  cream: "#f6f0e1",
  fieldGreen: "#2f5d3a",
  fieldGreenDark: "#234a2c",
  tomato: "#b23a2a",
  butter: "#f3d98b",
  wood: "#684828",
  ink: "#23301f",
  white: "#ffffff",
} as const;

export const POWERED_BY = "Powered by Honor Stand";
export const BUYER_DEFAULT_TAGLINE = "Add what you took, then check out.";
export const PAYMENT_TRUST_LINE = "Card, Apple Pay & Google Pay are handled by Stripe";
export const STRIPE_BRANDING_NOTE =
  "Your card checkout page uses the logo and colors in your Stripe account. Change them in Stripe under Settings → Branding.";
export const STRIPE_BRANDING_URL = "https://dashboard.stripe.com/settings/branding";
