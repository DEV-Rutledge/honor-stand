import type { Metadata } from "next";
import Link from "next/link";
import { card, OwnerShell } from "@/components/chrome";
import { SetupChecklist } from "@/components/client/setup-checklist";
import { ShareTodayCard } from "@/components/client/share-today-card";
import { TryTestSale } from "@/components/client/try-test-sale";
import { StockCountForm } from "@/components/client/stock-count-form";
import { InvoiceCard } from "@/components/invoice-card";
import { getDb } from "@/db";
import { formatCents } from "@/lib/money";
import { METHOD_LABEL, METHODS } from "@/lib/payments";
import { BRAND_DEFAULTS } from "@/lib/brand-defaults";
import { resolveBrand } from "@/lib/branding";
import { preordersLiveForStand, preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requestOrigin, requireStand, todayIn } from "@/lib/server";
import { preorderTally } from "@/services/preorders";
import { checkoutsForStandDay } from "@/services/checkout";
import { invoicesForDay, needsChecking } from "@/services/invoices";
import { livePublicForStand, publicLiveJson } from "@/services/live";
import { listProducts } from "@/services/products";
import { summarize } from "@/services/sales";
import { setupProgress } from "@/services/setup";
import { stockCountsForDay } from "@/services/stock-counts";
import { dailyTally } from "@/services/tally";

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
  const [invoices, check, products, counts] = await Promise.all([
    invoicesForDay(db, stand, day),
    needsChecking(db, stand.id),
    listProducts(db, stand.id, true),
    stockCountsForDay(db, stand.id, day),
  ]);
  const checkouts = await checkoutsForStandDay(
    db,
    stand.id,
    invoices.map((i) => i.id),
  );
  const s = summarize(invoices);
  const tracked = products.filter((p) => p.stock !== null);
  const progress = await setupProgress(db, stand);
  const preTally = preordersLiveForStand(stand) ? await preorderTally(db, stand, day) : null;
  const live = publicLiveJson(await livePublicForStand(db, stand));
  const origin = await requestOrigin();
  const tally = dailyTally(invoices, {
    endOfDay: day < today,
    checkouts,
    stockGaps: counts.map((c) => ({
      productName: c.productName,
      expected: c.expected,
      counted: c.counted,
    })),
    negativeStock: tracked
      .filter((p) => (p.stock ?? 0) < 0)
      .map((p) => ({ productName: p.name, stock: p.stock! })),
  });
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

  const itemsLine = (items: { name: string; qty: number }[]) =>
    items.length ? items.map((i) => `${i.qty} ${i.name}`).join(", ") : "nothing yet";

  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });

  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage"
      showPreorders={preordersOwnerTabVisible()}
    >
      <div className="flex flex-col gap-6">
        <SetupChecklist progress={progress} />
        <section className={`${card} flex flex-col gap-3`} aria-labelledby="try-test-sale">
          <h2 id="try-test-sale" className="text-xl font-semibold">
            Try a test sale
          </h2>
          <p className="text-sm text-muted-foreground">
            Walk through checkout on your own stand. Test sale, no charge. It does not create an
            invoice or change today&apos;s tally.
          </p>
          <TryTestSale slug={stand.slug} />
        </section>
        <ShareTodayCard slug={stand.slug} standName={stand.name} origin={origin} live={live} />
        <div className="flex items-center gap-3" data-testid="tally-brand">
          {stand.hasLogo && (
            // eslint-disable-next-line @next/next/no-img-element -- owner logo served from this site
            <img
              src={`/api/logo/${stand.slug}`}
              alt=""
              className="size-8 rounded-md bg-white object-contain"
            />
          )}
          <p className="font-semibold">{stand.name}</p>
        </div>
        <div
          className="h-1 rounded-full"
          style={{
            background: BRAND_DEFAULTS.ownerAppKeepsCurrentLook
              ? brand.applied
                ? brand.accentStripe
                : "var(--primary)"
              : "var(--owner-accent, var(--primary))",
          }}
          aria-hidden
        />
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

          <section
            aria-labelledby="tally"
            className={`${card} flex flex-col gap-3`}
            data-testid="daily-tally"
          >
            <h3 id="tally" className="text-xl font-semibold">
              Daily tally
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-sm text-muted-foreground">Expected</p>
                <p className="text-2xl font-semibold" data-testid="tally-expected">
                  {formatCents(tally.expectedCents)}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Received</p>
                <p className="text-2xl font-semibold" data-testid="tally-received">
                  {formatCents(tally.receivedCents)}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Short</p>
                <p className="text-2xl font-semibold" data-testid="tally-short">
                  {formatCents(tally.shortfallCents)}
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Waiting on you {formatCents(tally.waitingCents)} · Unclaimed{" "}
              {formatCents(tally.unclaimedCents)} · Not received{" "}
              {formatCents(tally.notReceivedCents)}
            </p>
            <p className="text-sm">
              If waiting payments don&apos;t arrive, shortfall is{" "}
              {formatCents(tally.shortfallCents)}. If they do,{" "}
              {formatCents(tally.shortfallIfWaitingPaysCents)}.
            </p>
            <p className="text-sm">
              <strong>Taken:</strong> {itemsLine(tally.taken)}
            </p>
            <p className="text-sm">
              <strong>Received for:</strong> {itemsLine(tally.receivedItems)}
            </p>
            {tally.flags.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm" aria-label="Tally flags">
                {tally.flags.map((f) => (
                  <li key={f.kind + f.label}>
                    {f.label}
                    {f.invoiceNumbers.length
                      ? ` · ${f.invoiceNumbers.map((n) => `#${n}`).join(", ")}`
                      : ""}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {preTally && (
            <section aria-labelledby="preorder-tally" className={`${card} flex flex-col gap-2`} data-testid="preorder-tally">
              <h3 id="preorder-tally" className="text-xl font-semibold">
                Preorders
              </h3>
              <p className="text-sm">
                Card {formatCents(preTally.receivedCardCents)} · Other{" "}
                {formatCents(preTally.receivedOtherCents)} · Refunds{" "}
                {formatCents(preTally.refundedCents)}
              </p>
              <p className="text-sm">
                Pickups today: {preTally.pickupsToday} orders, {preTally.pickedUp} picked up,{" "}
                {preTally.balanceDue} balance due
              </p>
              {preTally.flags.length > 0 && (
                <ul className="text-sm" aria-label="Preorder flags">
                  {preTally.flags.map((f) => (
                    <li key={f.kind}>{f.label}</li>
                  ))}
                </ul>
              )}
              <a
                className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
                href="/manage/preorders"
              >
                Open preorders
              </a>
            </section>
          )}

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

          <StockCountForm
            day={day}
            products={tracked.map((p) => ({ id: p.id, name: p.name, stock: p.stock! }))}
          />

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
            <p className="text-muted-foreground">
              No sales yet today. When buyers check out, they&apos;ll show up here.
            </p>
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
