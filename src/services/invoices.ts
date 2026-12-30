import { z } from "zod";
import type { Db } from "@/db";
import { newId, newInvoiceToken } from "@/lib/keys";
import { enabledMethods, METHODS, type Method, type Payments } from "@/lib/payments";
import { DEMO_NO_RECORDS } from "@/lib/demo";
import { bumpLiveVersion } from "./live-version";
import { NotFound } from "./products";
import { allow } from "./rate-limit";
import { RateLimited, type Stand } from "./stands";

export const STATUSES = ["open", "buyer_paid", "received", "not_received", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  open: "Not paid yet",
  buyer_paid: "Buyer says paid",
  received: "Received",
  not_received: "Not received",
  cancelled: "Cancelled",
};

/** Open invoices older than this show as Unclaimed to the owner. */
export const UNCLAIMED_AFTER_MS = 2 * 60 * 60 * 1000;
export const MAX_LINES = 30;
export const MAX_QTY = 50;

export interface InvoiceLine {
  productId: string | null;
  name: string;
  unitCents: number;
  qty: number;
}

export interface Invoice {
  id: string;
  number: number;
  token: string;
  status: Status;
  method: Method | null;
  totalCents: number;
  createdAt: Date;
  buyerPaidAt: Date | null;
  settledAt: Date | null;
  confirmedBy: "stripe" | "owner" | null;
  paidCents: number | null;
  lines: InvoiceLine[];
}

type Row = {
  id: string;
  number: number;
  token: string;
  status: Status;
  method: Method | null;
  total_cents: number;
  created_at: Date | string;
  buyer_paid_at: Date | string | null;
  settled_at: Date | string | null;
  confirmed_by: "stripe" | "owner" | null;
  paid_cents: number | null;
};
type LineRow = {
  invoice_id: string;
  product_id: string | null;
  name: string;
  unit_cents: number;
  qty: number;
};

const COLS =
  "id, number, token, status, method, total_cents, created_at, buyer_paid_at, settled_at, confirmed_by, paid_cents";
const date = (v: Date | string | null) => (v === null ? null : new Date(v));

async function withLines(db: Db, standId: string, rows: Row[]): Promise<Invoice[]> {
  if (!rows.length) return [];
  const lines = await db.query<LineRow>(
    `select invoice_id, product_id, name, unit_cents, qty from invoice_lines
     where stand_id = $1 and invoice_id = any($2::uuid[]) order by line_no`,
    [standId, rows.map((r) => r.id)],
  );
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    token: r.token,
    status: r.status,
    method: r.method,
    totalCents: r.total_cents,
    createdAt: new Date(r.created_at),
    buyerPaidAt: date(r.buyer_paid_at),
    settledAt: date(r.settled_at),
    confirmedBy: r.confirmed_by,
    paidCents: r.paid_cents,
    lines: lines
      .filter((l) => l.invoice_id === r.id)
      .map((l) => ({ productId: l.product_id, name: l.name, unitCents: l.unit_cents, qty: l.qty })),
  }));
}

export const cartSchema = z.object({
  lines: z
    .array(z.object({ productId: z.uuid(), qty: z.number().int().min(1).max(MAX_QTY) }))
    .min(1, "Your cart is empty")
    .max(MAX_LINES),
});

/**
 * Turns a buyer's cart into a numbered invoice. Prices come from the database, never from the buyer.
 * Sold-out items can still be paid for: at an honor stand the buyer already has them in hand.
 */
export async function createInvoice(db: Db, stand: Stand, input: unknown): Promise<Invoice> {
  if (stand.isDemo) throw new Error(DEMO_NO_RECORDS);
  const cart = cartSchema.parse(input);
  if (!(await allow(db, `invoice:${stand.id}`, 20, 60))) {
    throw new RateLimited("This stand is very busy. Wait a minute and try again.");
  }
  // Merge duplicate lines so each product appears once.
  const qty = new Map<string, number>();
  for (const l of cart.lines)
    qty.set(l.productId, Math.min(MAX_QTY, (qty.get(l.productId) ?? 0) + l.qty));

  return db.transaction(async (tx) => {
    const products = await tx.query<{ id: string; name: string; price_cents: number }>(
      "select id, name, price_cents from products where stand_id = $1 and active and id = any($2::uuid[]) order by sort_order",
      [stand.id, [...qty.keys()]],
    );
    if (products.length !== qty.size)
      throw new NotFound("Something in your cart is no longer for sale. Refresh and try again.");

    const [{ n }] = (await tx.query<{ n: number }>(
      "update stands set next_invoice_no = next_invoice_no + 1 where id = $1 returning next_invoice_no - 1 as n",
      [stand.id],
    )) as [{ n: number }];

    const lines = products.map((p) => ({
      productId: p.id,
      name: p.name,
      unitCents: p.price_cents,
      qty: qty.get(p.id)!,
    }));
    const total = lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
    const id = newId();
    const rows = await tx.query<Row>(
      `insert into invoices (id, stand_id, number, token, status, total_cents)
       values ($1, $2, $3, $4, 'open', $5) returning ${COLS}`,
      [id, stand.id, n, newInvoiceToken(), total],
    );
    let lineNo = 0;
    for (const l of lines) {
      await tx.query(
        `insert into invoice_lines (id, stand_id, invoice_id, product_id, name, unit_cents, qty, line_no)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [newId(), stand.id, id, l.productId, l.name, l.unitCents, l.qty, ++lineNo],
      );
      await tx.query(
        "update products set stock = stock - $3 where id = $1 and stand_id = $2 and stock is not null",
        [l.productId, stand.id, l.qty],
      );
    }
    await bumpLiveVersion(tx, stand.id);
    return (await withLines(tx, stand.id, rows))[0]!;
  });
}

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);

/** The buyer's view, reached only through the private link. */
export async function invoiceByToken(
  db: Db,
  token: string,
): Promise<{ invoice: Invoice; standId: string } | null> {
  if (!tokenSchema.safeParse(token).success) return null;
  const rows = await db.query<Row & { stand_id: string }>(
    `select ${COLS}, stand_id from invoices where token = $1`,
    [token],
  );
  const r = rows[0];
  if (!r) return null;
  return { invoice: (await withLines(db, r.stand_id, [r]))[0]!, standId: r.stand_id };
}

/** Buyer picked a payment option and says they paid. Only from Not paid yet (or switching method before the owner settles). */
export async function buyerPaid(
  db: Db,
  token: string,
  method: Method,
  payments: Payments,
): Promise<void> {
  if (method === "card" || !(enabledMethods(payments) as readonly string[]).includes(method))
    throw new Error("That payment option isn't available here");
  const rows = await db.query(
    `update invoices set status = 'buyer_paid', method = $2, buyer_paid_at = now()
     where token = $1 and status in ('open', 'buyer_paid') returning id`,
    [token, method],
  );
  if (!rows[0]) throw new NotFound("This invoice can't be changed anymore");
}

/** Buyer cancels before paying: stock goes back. */
export async function buyerCancel(db: Db, token: string): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx.query<{ id: string; stand_id: string }>(
      "update invoices set status = 'cancelled', settled_at = now() where token = $1 and status = 'open' returning id, stand_id",
      [token],
    );
    const inv = rows[0];
    if (!inv) throw new NotFound("Only an unpaid invoice can be cancelled");
    await restoreStock(tx, inv.stand_id, inv.id);
    await bumpLiveVersion(tx, inv.stand_id);
  });
}

async function restoreStock(tx: Db, standId: string, invoiceId: string) {
  await tx.query(
    `update products p set stock = p.stock + l.qty
     from invoice_lines l
     where l.invoice_id = $2 and l.stand_id = $1 and p.id = l.product_id and p.stand_id = $1 and p.stock is not null`,
    [standId, invoiceId],
  );
}

/** Owner settles an invoice after checking their payment app. */
export async function ownerSetStatus(
  db: Db,
  standId: string,
  invoiceId: string,
  status: "received" | "not_received" | "buyer_paid",
  method?: Method,
): Promise<void> {
  if (method !== undefined && !METHODS.includes(method)) throw new Error("Unknown payment method");
  const rows = await db.query(
    `update invoices set status = $3, method = coalesce($4, method),
       confirmed_by = case when $3 = 'received' then 'owner' when $3 = 'buyer_paid' then null else confirmed_by end,
       paid_cents = case when $3 = 'received' then coalesce(paid_cents, total_cents) when $3 = 'buyer_paid' then null else paid_cents end,
       settled_at = case when $3 = 'buyer_paid' then null else now() end
     where id = $1 and stand_id = $2 and status <> 'cancelled' returning id`,
    [invoiceId, standId, status, method ?? null],
  );
  if (!rows[0]) throw new NotFound();
}

/** Invoices created on a local calendar day in the stand's time zone, newest first. */
export async function invoicesForDay(db: Db, stand: Stand, day: string): Promise<Invoice[]> {
  const rows = await db.query<Row>(
    `select ${COLS} from invoices
     where stand_id = $1 and (created_at at time zone $2)::date = $3::date
     order by number desc`,
    [stand.id, stand.timeZone, day],
  );
  return withLines(db, stand.id, rows);
}

export async function invoicesBetween(
  db: Db,
  stand: Stand,
  from: string,
  to: string,
): Promise<Invoice[]> {
  const rows = await db.query<Row>(
    `select ${COLS} from invoices
     where stand_id = $1 and (created_at at time zone $2)::date between $3::date and $4::date
     order by number`,
    [stand.id, stand.timeZone, from, to],
  );
  return withLines(db, stand.id, rows);
}

/** Invoices that need the owner's eye, from any day: buyer says paid, or unclaimed. */
export async function needsChecking(db: Db, standId: string, now = new Date()): Promise<Invoice[]> {
  const rows = await db.query<Row>(
    `select ${COLS} from invoices
     where stand_id = $1 and (status = 'buyer_paid' or (status = 'open' and created_at < $2))
     order by number desc limit 100`,
    [standId, new Date(now.getTime() - UNCLAIMED_AFTER_MS)],
  );
  return withLines(db, standId, rows);
}

export const isUnclaimed = (i: Invoice, now = new Date()) =>
  i.status === "open" && now.getTime() - i.createdAt.getTime() > UNCLAIMED_AFTER_MS;
