import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandSurface, BuyerHeader, PaymentTrust, PoweredBy } from "@/components/brand-frame";
import { ConfirmingPayment } from "@/components/client/confirming";
import { Pay, type PayOption } from "@/components/client/pay";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { formatCents } from "@/lib/money";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import {
  enabledMethods,
  METHOD_LABEL,
  NEEDS_MANUAL_NOTE,
  paymentLink,
  paymentNote,
  paymentsSchema,
} from "@/lib/payments";
import { DEMO_RECEIPT } from "@/lib/demo";
import { canOfferCard, confirmFromReturn } from "@/services/checkout";
import { invoiceByToken } from "@/services/invoices";
import { cardReady, getStandStripe } from "@/services/stand-stripe";
import { standById } from "@/services/stands";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your invoice · Honor Stand", robots: { index: false } };

export default async function InvoicePage({ params, searchParams }: PageProps<"/i/[token]">) {
  const db = await getDb();
  const token = (await params).token;
  const q = await searchParams;
  const paid = q.paid === "1";
  const canceled = q.canceled === "1";
  const sessionId = typeof q.session_id === "string" ? q.session_id : null;
  if (paid) await confirmFromReturn(db, token, sessionId);

  const found = await invoiceByToken(db, token);
  if (!found) notFound();
  const { invoice: inv } = found;
  const stand = await standById(db, found.standId);
  if (!stand) notFound();
  const payments = paymentsSchema
    .catch({ venmo: "", cashapp: "", paypal: "", square: "", cash: true })
    .parse(stand.payments);
  const demo = stand.isDemo;
  const note = paymentNote(inv.number, inv.lines);
  const total = formatCents(inv.totalCents);
  const options: PayOption[] = enabledMethods(payments).map((m) => ({
    method: m,
    label: METHOD_LABEL[m],
    link: paymentLink(m, payments, inv.totalCents, note),
    manualNote: NEEDS_MANUAL_NOTE[m],
  }));
  const offerCard =
    !demo &&
    canOfferCard(inv.totalCents, cardReady(await getStandStripe(db, found.standId)));
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: stand.timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const confirming = paid && inv.status !== "received";
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });
  const logoSrc = stand.hasLogo ? `/api/logo/${stand.slug}` : null;

  return (
    <BrandSurface brand={brand}>
      <BuyerHeader
        brand={brand}
        name={`Invoice #${inv.number}`}
        kicker={stand.name}
        logoSrc={logoSrc}
        titleTestId="invoice-number"
      />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-5 py-5">
        {demo && (
          <p
            role="status"
            className="rounded-lg border-2 px-4 py-3 font-medium"
            style={{ borderColor: brand.applied ? brand.accentStripe : "var(--primary)" }}
          >
            Demo stand. Nothing here is for sale and no payment is taken.
          </p>
        )}
        <PaymentTrust brand={brand} />
        <section aria-label="Items" className="rounded-lg border bg-card p-4">
          <ul className="flex flex-col gap-1">
            {inv.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 text-lg">
                <span>
                  {l.qty} × {l.name}
                </span>
                <span>{formatCents(l.qty * l.unitCents)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t pt-3 text-2xl font-semibold">
            <span>Total</span>
            <span data-testid="invoice-total">{total}</span>
          </p>
        </section>

        {canceled && inv.status === "open" && (
          <p className="text-lg">Card checkout was cancelled. You can pay another way below.</p>
        )}

        {confirming && <ConfirmingPayment />}

        {inv.status === "open" &&
          !confirming &&
          (options.length > 0 || offerCard ? (
            <Pay
              token={inv.token}
              number={inv.number}
              total={total}
              options={options}
              cardPay={offerCard}
              saveCardEnabled={PAY_DEFAULTS.saveCardEnabled && !demo}
            />
          ) : (
            <p>This stand hasn&apos;t set up payment options yet. Please leave cash if you can.</p>
          ))}

        {inv.status === "cancelled" && (
          <p className="text-lg">
            This order was cancelled.{" "}
            <Link
              className="font-medium text-primary underline underline-offset-4"
              href={`/s/${stand.slug}`}
            >
              Back to the stand
            </Link>
          </p>
        )}

        {(inv.status === "buyer_paid" ||
          inv.status === "received" ||
          inv.status === "not_received") && (
          <section
            aria-label="Receipt"
            className={`rounded-lg border-2 bg-card p-4 ${brand.applied ? "" : "border-primary"}`}
            style={brand.applied ? { borderColor: brand.accentStripe } : undefined}
            data-testid="receipt"
          >
            <p className="text-2xl font-semibold">Thank you!</p>
            <p className="mt-1 text-lg font-medium">You&apos;re all done. Enjoy!</p>
            {demo && <p className="mt-1 text-lg font-medium">{DEMO_RECEIPT}</p>}
            <p className="mt-1 text-lg">
              Invoice #{inv.number} · {total}
              {inv.method
                ? ` · ${inv.method === "card" ? "Paid by card" : METHOD_LABEL[inv.method]}`
                : ""}
            </p>
            <p className="text-muted-foreground">
              {inv.buyerPaidAt ? `Marked paid ${when.format(inv.buyerPaidAt)}` : ""}
              {inv.status === "received" && inv.confirmedBy === "stripe"
                ? " · Paid by card."
                : inv.status === "received"
                  ? " · The stand confirmed your payment."
                  : ""}
            </p>
            {inv.confirmedBy === "stripe" && (
              <p className="mt-1 text-sm text-muted-foreground">
                Card payment confirmed automatically.
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              Keep this page or take a screenshot as your receipt.
            </p>
            <p className="mt-4">
              <Link
                className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
                href={`/s/${stand.slug}`}
              >
                Back to the stand
              </Link>
            </p>
          </section>
        )}
      </main>
      <PoweredBy brand={brand} />
    </BrandSurface>
  );
}
