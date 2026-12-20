import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pay, type PayOption } from "@/components/client/pay";
import { getDb } from "@/db";
import { formatCents } from "@/lib/money";
import {
  enabledMethods,
  METHOD_LABEL,
  NEEDS_MANUAL_NOTE,
  paymentLink,
  paymentNote,
  paymentsSchema,
} from "@/lib/payments";
import { invoiceByToken } from "@/services/invoices";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your invoice · Honor Stand", robots: { index: false } };

export default async function InvoicePage({ params }: PageProps<"/i/[token]">) {
  const db = await getDb();
  const found = await invoiceByToken(db, (await params).token);
  if (!found) notFound();
  const { invoice: inv } = found;
  const [stand] = await db.query<{
    name: string;
    slug: string;
    time_zone: string;
    payments: unknown;
  }>("select name, slug, time_zone, payments from stands where id = $1", [found.standId]);
  if (!stand) notFound();
  const payments = paymentsSchema
    .catch({ venmo: "", cashapp: "", paypal: "", square: "", cash: true })
    .parse(stand.payments);
  const note = paymentNote(inv.number, inv.lines);
  const total = formatCents(inv.totalCents);
  const options: PayOption[] = enabledMethods(payments).map((m) => ({
    method: m,
    label: METHOD_LABEL[m],
    link: paymentLink(m, payments, inv.totalCents, note),
    manualNote: NEEDS_MANUAL_NOTE[m],
  }));
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: stand.time_zone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <>
      <header className="band-dark px-5 py-5">
        <div className="mx-auto max-w-3xl">
          <p className="text-sm text-muted-foreground">{stand.name}</p>
          <h1 className="text-3xl font-semibold" data-testid="invoice-number">
            Invoice #{inv.number}
          </h1>
        </div>
      </header>
      <div className="prism-rule" />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-5 py-5">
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

        {inv.status === "open" &&
          (options.length > 0 ? (
            <Pay token={inv.token} number={inv.number} total={total} options={options} />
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
            className="rounded-lg border-2 border-primary bg-card p-4"
            data-testid="receipt"
          >
            <p className="text-2xl font-semibold">Thank you!</p>
            <p className="mt-1 text-lg">
              Invoice #{inv.number} · {total}
              {inv.method ? ` · ${METHOD_LABEL[inv.method]}` : ""}
            </p>
            <p className="text-muted-foreground">
              {inv.buyerPaidAt ? `Marked paid ${when.format(inv.buyerPaidAt)}` : ""}
              {inv.status === "received" ? " · The stand confirmed your payment." : ""}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Keep this page or take a screenshot as your receipt.
            </p>
          </section>
        )}
      </main>
    </>
  );
}
