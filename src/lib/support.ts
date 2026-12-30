/**
 * Honor Stand support contact. Change the email here; UI and Stripe owner
 * messages read from this file.
 */
export const SUPPORT_EMAIL = "ryan@rutledgelogic.com";

/** Subject line on the mailto link. */
export const SUPPORT_MAIL_SUBJECT = "Honor Stand help";

export function supportMailto(subject = SUPPORT_MAIL_SUBJECT): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

/** Owner-facing Stripe/setup errors. Farmers contact Honor Stand, not buyers. */
export const SUPPORT_CONTACT_HINT = `Contact support at ${SUPPORT_EMAIL}.`;
