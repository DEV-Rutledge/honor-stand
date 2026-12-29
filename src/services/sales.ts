import { METHODS, type Method } from "@/lib/payments";
import type { Invoice, Status } from "./invoices";

export interface DaySummary {
  invoices: number;
  /** Everything checked out, whether or not it was paid: what left the stand. */
  checkedOutCents: number;
  receivedCents: number;
  awaitingCents: number;
  notReceivedCents: number;
  byMethod: Record<Method | "none", number>;
  items: { name: string; qty: number; cents: number }[];
}

const counts = (s: Status) => s !== "cancelled";

export function summarize(invoices: Invoice[]): DaySummary {
  const byMethod = Object.fromEntries(
    [...METHODS, "none"].map((m) => [m, 0]),
  ) as DaySummary["byMethod"];
  const items = new Map<string, { name: string; qty: number; cents: number }>();
  const sum: DaySummary = {
    invoices: 0,
    checkedOutCents: 0,
    receivedCents: 0,
    awaitingCents: 0,
    notReceivedCents: 0,
    byMethod,
    items: [],
  };
  for (const inv of invoices) {
    if (!counts(inv.status)) continue;
    sum.invoices++;
    sum.checkedOutCents += inv.totalCents;
    if (inv.status === "received") sum.receivedCents += inv.paidCents ?? inv.totalCents;
    else if (inv.status === "not_received") sum.notReceivedCents += inv.totalCents;
    else sum.awaitingCents += inv.totalCents;
    byMethod[inv.method ?? "none"] += inv.totalCents;
    for (const l of inv.lines) {
      const k = l.name.toLowerCase();
      const it = items.get(k) ?? { name: l.name, qty: 0, cents: 0 };
      it.qty += l.qty;
      it.cents += l.qty * l.unitCents;
      items.set(k, it);
    }
  }
  sum.items = [...items.values()].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  return sum;
}

/** A CSV cell. Text a spreadsheet would run as a formula gets a leading apostrophe. */
function cell(v: string | number): string {
  if (typeof v === "number") return String(v);
  let s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
const row = (v: (string | number)[]) => v.map(cell).join(",");
const dollars = (c: number) => (c / 100).toFixed(2);

/** One row per line item, with its invoice's number, status and method, so a spreadsheet can total any way. */
export function salesCsv(invoices: Invoice[], timeZone: string): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const out = [
    row([
      "invoice",
      "date_time",
      "status",
      "method",
      "item",
      "qty",
      "unit_price",
      "line_total",
      "invoice_total",
      "confirmed_by",
      "paid_amount",
    ]),
  ];
  for (const inv of invoices) {
    const when = fmt.format(inv.createdAt).replace(",", "");
    for (const l of inv.lines) {
      out.push(
        row([
          inv.number,
          when,
          inv.status,
          inv.method ?? "",
          l.name,
          l.qty,
          dollars(l.unitCents),
          dollars(l.unitCents * l.qty),
          dollars(inv.totalCents),
          inv.confirmedBy ?? "",
          inv.paidCents === null ? "" : dollars(inv.paidCents),
        ]),
      );
    }
  }
  return out.join("\r\n") + "\r\n";
}
