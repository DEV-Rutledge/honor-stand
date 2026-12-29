import type { Metadata } from "next";
import { OwnerShell } from "@/components/chrome";
import { PaymentsForm } from "@/components/client/payments-form";
import { StripeBrandingNote } from "@/components/client/stripe-branding-note";
import { StripeConnect } from "@/components/client/stripe-connect";
import { getDb } from "@/db";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import { requireStand } from "@/lib/server";
import { refreshAccountStatus, stripeStatus } from "@/services/stand-stripe";

export const metadata: Metadata = { title: "Payments · Honor Stand", robots: { index: false } };

export default async function PaymentsPage({ searchParams }: PageProps<"/manage/payments">) {
  const stand = await requireStand();
  const db = await getDb();
  const q = await searchParams;
  const status =
    q.stripe === "return"
      ? await refreshAccountStatus(db, stand.id)
      : await stripeStatus(db, stand.id);
  return (
    <OwnerShell standName={stand.name} slug={stand.slug} active="/manage/payments">
      <h1 className="mb-1 text-2xl font-semibold">How buyers pay you</h1>
      <p className="mb-4 text-muted-foreground">
        Money goes straight to your own accounts. Honor Stand never touches it and charges nothing.
        Each payment app charges its usual fees.
      </p>
      <div className="mb-6">
        <StripeConnect initial={status} cardToggle={PAY_DEFAULTS.cardToggleEnabled} />
        <StripeBrandingNote connected={status.connected} />
      </div>
      <PaymentsForm initial={stand.payments} />
    </OwnerShell>
  );
}
