import type { Metadata } from "next";
import { OwnerShell } from "@/components/chrome";
import { PaymentsForm } from "@/components/client/payments-form";
import { StripeBrandingNote } from "@/components/client/stripe-branding-note";
import { StripeConnect } from "@/components/client/stripe-connect";
import { getDb } from "@/db";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import { preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requireStand } from "@/lib/server";
import {
  isOwnerStripeSetupError,
  STRIPE_CONNECT_OWNER_MESSAGE,
  STRIPE_KEY_OWNER_MESSAGE,
  StripeNotConfigured,
} from "@/lib/stripe";
import { refreshAccountStatus, stripeStatus } from "@/services/stand-stripe";

export const metadata: Metadata = { title: "Payments · Honor Stand", robots: { index: false } };

export default async function PaymentsPage({ searchParams }: PageProps<"/manage/payments">) {
  const stand = await requireStand();
  const db = await getDb();
  const q = await searchParams;
  let stripeError: string | null =
    q.stripe === "permission"
      ? STRIPE_KEY_OWNER_MESSAGE
      : q.stripe === "setup"
        ? STRIPE_CONNECT_OWNER_MESSAGE
        : q.stripe === "config"
          ? new StripeNotConfigured().message
          : q.stripe === "error"
            ? "Couldn't start Stripe setup. Try again, or contact support."
            : null;
  let status;
  try {
    status =
      q.stripe === "return"
        ? await refreshAccountStatus(db, stand.id)
        : await stripeStatus(db, stand.id);
  } catch (e) {
    if (!isOwnerStripeSetupError(e)) throw e;
    stripeError = e.message;
    status = await stripeStatus(db, stand.id);
  }
  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage/payments"
      showPreorders={preordersOwnerTabVisible()}
    >
      <h1 className="mb-1 text-2xl font-semibold">How buyers pay you</h1>
      <p className="mb-4 text-muted-foreground">
        Money goes straight to your own accounts. Honor Stand never touches it and charges nothing.
        Each payment app charges its usual fees.
      </p>
      <div className="mb-6">
        <StripeConnect
          initial={status}
          cardToggle={PAY_DEFAULTS.cardToggleEnabled}
          initialError={stripeError}
        />
        <StripeBrandingNote connected={status.connected} />
      </div>
      <PaymentsForm initial={stand.payments} />
    </OwnerShell>
  );
}
