import type { Metadata } from "next";
import Link from "next/link";
import { card, OwnerShell } from "@/components/chrome";
import { InvoiceCard } from "@/components/invoice-card";
import { getDb } from "@/db";
import { formatCents } from "@/lib/money";
import { METHOD_LABEL, METHODS } from "@/lib/payments";
import { requireStand, todayIn } from "@/lib/server";
import { invoicesForDay, needsChecking } from "@/services/invoices";
import { summarize } from "@/services/sales";

export const metadata: Metadata = { title: "Sales · Honor Stand", robots: { index: false } };

const shift = (day: string, by: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
};

export default async function SalesPage({ searchParams }: PageProps<"/manage">) {
  const stand = await requireStand();
  const today = todayIn(stand.timeZone);
  const raw = (await searchParams).day;
  const day = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;
  const db = await getDb();
  const [invoices, check] = await Promise.all([
    invoicesForDay(db, stand, day),
    needsChecking(db, stand.id),
  ]);
  const s = summarize(invoices);
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  const stat = (name: string, cents: number, testId: string) => (
    <div className={card}>
      <p className="text-sm text-muted-foreground">{name}</p>
      <p className="text-2xl font-semibold" data-testid={testId}>
        {formatCents(cents)}
      </p>
    </div>
  );

  return (
    <OwnerShell standName={stand.name} slug={stand.slug} active="/manage">
      <div className="flex flex-col gap-6">
        {check.length > 0 && (
          <section aria-labelledby="check" className="flex flex-col gap-3">
            <h2 id="check" className="text-xl font-semibold">
              Needs checking ({check.length})
            </h2>
            <p className="text-sm text-muted-foreground">
              Buyers who said they paid, and checkouts nobody paid for after 2 hours. Look for the
              invoice number in your payment app, then tap Received or Not received.
            </p>
            {check.map((inv) => (
              <InvoiceCard key={inv.id} inv={inv} timeZone={stand.timeZone} showDate />
            ))}
          </section>
        )}

        <section aria-labelledby="day" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="day" className="text-xl font-semibold">
              {day === today ? "Today" : label}
            </h2>
            <nav aria-label="Change day" className="flex gap-1">
              <Link
                className="inline-flex min-h-11 items-center px-2 text-primary underline underline-offset-4"
                href={`/manage?day=${shift(day, -1)}`}
              >
                ← Earlier
              </Link>
              {day !== today && (
                <Link
                  className="inline-flex min-h-11 items-center px-2 text-primary underline underline-offset-4"
                  href={`/manage?day=${shift(day, 1)}`}
                >
                  Later →
                </Link>
              )}
            </nav>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stat("Checked out", s.checkedOutCents, "sum-checked-out")}
            {stat("Received", s.receivedCents, "sum-received")}
            {stat("To check", s.awaitingCents, "sum-awaiting")}
            {stat("Not received", s.notReceivedCents, "sum-not-received")}
          </div>

          {s.items.length > 0 && (
            <div className={card}>
              <h3 className="font-semibold">Items sold</h3>
              <table className="mt-2 w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1 font-medium">Item</th>
                    <th className="py-1 text-right font-medium">Qty</th>
                    <th className="py-1 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {s.items.map((it) => (
                    <tr key={it.name} className="border-t">
                      <td className="py-1.5">{it.name}</td>
                      <td className="py-1.5 text-right">{it.qty}</td>
                      <td className="py-1.5 text-right">{formatCents(it.cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-sm text-muted-foreground">
                By payment:{" "}
                {[...METHODS, "none" as const]
                  .filter((m) => s.byMethod[m] > 0)
                  .map(
                    (m) =>
                      `${m === "none" ? "Not chosen" : METHOD_LABEL[m]} ${formatCents(s.byMethod[m])}`,
                  )
                  .join(" · ")}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-x-4">
            <a
              className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
              href={`/api/manage/export?from=${day}&to=${day}`}
            >
              Export this day (CSV)
            </a>
            <a
              className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
              href={`/api/manage/export?from=${shift(today, -29)}&to=${today}`}
            >
              Export last 30 days
            </a>
          </div>

          {invoices.length === 0 ? (
            <p className="text-muted-foreground">No checkouts on this day.</p>
          ) : (
            <div className="flex flex-col gap-3" data-testid="day-invoices">
              {invoices.map((inv) => (
                <InvoiceCard key={inv.id} inv={inv} timeZone={stand.timeZone} />
              ))}
            </div>
          )}
        </section>
      </div>
    </OwnerShell>
  );
}
