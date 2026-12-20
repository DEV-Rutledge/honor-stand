import type { Metadata } from "next";
import { OwnerShell } from "@/components/chrome";
import { PaymentsForm } from "@/components/client/payments-form";
import { requireStand } from "@/lib/server";

export const metadata: Metadata = { title: "Payments · Honor Stand", robots: { index: false } };

export default async function PaymentsPage() {
  const stand = await requireStand();
  return (
    <OwnerShell standName={stand.name} slug={stand.slug} active="/manage/payments">
      <h1 className="mb-1 text-2xl font-semibold">How buyers pay you</h1>
      <p className="mb-4 text-muted-foreground">
        Money goes straight to your own accounts. Honor Stand never touches it and charges nothing.
        Each payment app charges its usual fees.
      </p>
      <PaymentsForm initial={stand.payments} />
    </OwnerShell>
  );
}
