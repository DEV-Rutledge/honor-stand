import { STRIPE_BRANDING_NOTE, STRIPE_BRANDING_URL } from "@/lib/brand-defaults";

/** Isolated from StripeConnect so this can merge before or after PR #4. */
export function StripeBrandingNote({ connected }: { connected: boolean }) {
  if (!connected) return null;
  return (
    <p className="mt-3 text-sm text-muted-foreground" data-testid="stripe-branding-note">
      {STRIPE_BRANDING_NOTE}{" "}
      <a
        className="underline underline-offset-4"
        href={STRIPE_BRANDING_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open Stripe branding
      </a>
    </p>
  );
}
