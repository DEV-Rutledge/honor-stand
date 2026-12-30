import { describe, expect, it } from "vitest";
import {
  SUPPORT_CONTACT_HINT,
  SUPPORT_EMAIL,
  SUPPORT_MAIL_SUBJECT,
  supportMailto,
} from "@/lib/support";
import {
  STRIPE_CONNECT_OWNER_MESSAGE,
  STRIPE_KEY_BUYER_MESSAGE,
  STRIPE_KEY_OWNER_MESSAGE,
  StripeNotConfigured,
} from "@/lib/stripe";

describe("support contact", () => {
  it("keeps the email and mailto subject in one config spot", () => {
    expect(SUPPORT_EMAIL).toBe("ryan@rutledgelogic.com");
    expect(SUPPORT_MAIL_SUBJECT).toBe("Honor Stand help");
    expect(supportMailto()).toBe("mailto:ryan@rutledgelogic.com?subject=Honor%20Stand%20help");
    expect(SUPPORT_CONTACT_HINT).toContain(SUPPORT_EMAIL);
  });

  it("tells owners to contact support on Stripe setup errors, and keeps that off buyer copy", () => {
    expect(STRIPE_KEY_OWNER_MESSAGE).toMatch(/contact support/i);
    expect(STRIPE_KEY_OWNER_MESSAGE).toContain(SUPPORT_EMAIL);
    expect(STRIPE_CONNECT_OWNER_MESSAGE).toMatch(/contact support/i);
    expect(STRIPE_CONNECT_OWNER_MESSAGE).toContain(SUPPORT_EMAIL);
    expect(new StripeNotConfigured().message).toMatch(/contact support/i);
    expect(STRIPE_KEY_BUYER_MESSAGE).not.toContain(SUPPORT_EMAIL);
    expect(STRIPE_KEY_BUYER_MESSAGE).not.toMatch(/contact support/i);
  });
});
