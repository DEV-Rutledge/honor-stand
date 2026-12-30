import { z } from "zod";
import type { Db } from "@/db";
import { newId, newPickupCode, newPreorderToken } from "@/lib/keys";
import { MAX_PRICE_CENTS } from "@/lib/money";
import { CARD_MINIMUM_CENTS } from "@/lib/pay-defaults";
import {
  COMPLIANCE_ACK_VERSION,
  HOLD_GRACE_MS,
  preordersLiveForStand,
} from "@/lib/preorder-flag";
import { DEMO_NO_RECORDS } from "@/lib/demo";
import { NotFound } from "./products";
import { allow } from "./rate-limit";
import { RateLimited, type Stand } from "./stands";

export const CATEGORIES = [
  "produce",
  "eggs",
  "baked",
  "meat",
  "poultry",
  "dairy",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];
export const REGULATED: Category[] = ["meat", "poultry", "dairy"];

export const ORDER_STATUSES = [
  "held",
  "reserved",
  "picked_up",
  "no_show",
  "cancelled",
  "expired",
  "refunded",
  "paid_after_release",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type PreorderItem = {
  id: string;
  standId: string;
  productId: string | null;
  name: string;
  note: string;
  category: Category;
  priceType: "fixed" | "deposit";
  priceCents: number;
  finalPriceCents: number | null;
  pricePerLbCents: number | null;
  qtyOffered: number;
  perOrderLimit: number;
  cutoffAt: Date | null;
  complianceAckAt: Date | null;
  open: boolean;
  createdAt: Date;
};

export type PickupWindow = {
  id: string;
  standId: string;
  startsAt: Date;
  endsAt: Date;
  place: string;
  capacity: number;
  cancelledAt: Date | null;
};

export type OrderLine = { itemId: string; name: string; qty: number; unitCents: number };

export type PreorderOrder = {
  id: string;
  standId: string;
  number: number;
  token: string;
  pickupCode: string;
  windowId: string;
  buyerName: string;
  buyerEmail: string | null;
  buyerPhone: string | null;
  buyerNote: string;
  status: OrderStatus;
  dueNowCents: number;
  paidCents: number;
  deposit: boolean;
  finalWeightLb: number | null;
  finalPriceCents: number | null;
  balanceCents: number | null;
  balanceStatus: "not_due" | "due" | "paid_card" | "paid_other" | "waived";
  source: "buyer" | "farmer";
  confirmedBy: "stripe" | "owner" | null;
  holdExpiresAt: Date | null;
  cancelRequestedAt: Date | null;
  cancelReason: string | null;
  pickedUpAt: Date | null;
  stockReturned: boolean;
  createdAt: Date;
  lines: OrderLine[];
};

const date = (v: Date | string | null) => (v === null ? null : new Date(v));

type ItemRow = {
  id: string;
  stand_id: string;
  product_id: string | null;
  name: string;
  note: string;
  category: Category;
  price_type: "fixed" | "deposit";
  price_cents: number;
  final_price_cents: number | null;
  price_per_lb_cents: number | null;
  qty_offered: number;
  per_order_limit: number;
  cutoff_at: Date | string | null;
  compliance_ack_at: Date | string | null;
  open: boolean;
  created_at: Date | string;
};

const ITEM_COLS =
  "id, stand_id, product_id, name, note, category, price_type, price_cents, final_price_cents, price_per_lb_cents, qty_offered, per_order_limit, cutoff_at, compliance_ack_at, open, created_at";

function toItem(r: ItemRow): PreorderItem {
  return {
    id: r.id,
    standId: r.stand_id,
    productId: r.product_id,
    name: r.name,
    note: r.note,
    category: r.category,
    priceType: r.price_type,
    priceCents: r.price_cents,
    finalPriceCents: r.final_price_cents,
    pricePerLbCents: r.price_per_lb_cents,
    qtyOffered: r.qty_offered,
    perOrderLimit: r.per_order_limit,
    cutoffAt: date(r.cutoff_at),
    complianceAckAt: date(r.compliance_ack_at),
    open: r.open,
    createdAt: new Date(r.created_at),
  };
}

type WindowRow = {
  id: string;
  stand_id: string;
  starts_at: Date | string;
  ends_at: Date | string;
  place: string;
  capacity: number;
  cancelled_at: Date | string | null;
};

function toWindow(r: WindowRow): PickupWindow {
  return {
    id: r.id,
    standId: r.stand_id,
    startsAt: new Date(r.starts_at),
    endsAt: new Date(r.ends_at),
    place: r.place,
    capacity: r.capacity,
    cancelledAt: date(r.cancelled_at),
  };
}

type OrderRow = {
  id: string;
  stand_id: string;
  number: number;
  token: string;
  pickup_code: string;
  window_id: string;
  buyer_name: string;
  buyer_email: string | null;
  buyer_phone: string | null;
  buyer_note: string;
  status: OrderStatus;
  due_now_cents: number;
  paid_cents: number;
  deposit: boolean;
  final_weight_lb: string | number | null;
  final_price_cents: number | null;
  balance_cents: number | null;
  balance_status: PreorderOrder["balanceStatus"];
  source: "buyer" | "farmer";
  confirmed_by: "stripe" | "owner" | null;
  hold_expires_at: Date | string | null;
  cancel_requested_at: Date | string | null;
  cancel_reason: string | null;
  picked_up_at: Date | string | null;
  stock_returned: boolean;
  created_at: Date | string;
};

const ORDER_COLS =
  "id, stand_id, number, token, pickup_code, window_id, buyer_name, buyer_email, buyer_phone, buyer_note, status, due_now_cents, paid_cents, deposit, final_weight_lb, final_price_cents, balance_cents, balance_status, source, confirmed_by, hold_expires_at, cancel_requested_at, cancel_reason, picked_up_at, stock_returned, created_at";

function toOrder(r: OrderRow, lines: OrderLine[]): PreorderOrder {
  return {
    id: r.id,
    standId: r.stand_id,
    number: r.number,
    token: r.token,
    pickupCode: r.pickup_code,
    windowId: r.window_id,
    buyerName: r.buyer_name,
    buyerEmail: r.buyer_email,
    buyerPhone: r.buyer_phone,
    buyerNote: r.buyer_note,
    status: r.status,
    dueNowCents: r.due_now_cents,
    paidCents: r.paid_cents,
    deposit: r.deposit,
    finalWeightLb: r.final_weight_lb === null ? null : Number(r.final_weight_lb),
    finalPriceCents: r.final_price_cents,
    balanceCents: r.balance_cents,
    balanceStatus: r.balance_status,
    source: r.source,
    confirmedBy: r.confirmed_by,
    holdExpiresAt: date(r.hold_expires_at),
    cancelRequestedAt: date(r.cancel_requested_at),
    cancelReason: r.cancel_reason,
    pickedUpAt: date(r.picked_up_at),
    stockReturned: r.stock_returned,
    createdAt: new Date(r.created_at),
    lines,
  };
}

async function withLines(db: Db, standId: string, rows: OrderRow[]): Promise<PreorderOrder[]> {
  if (!rows.length) return [];
  const lines = await db.query<{
    order_id: string;
    item_id: string;
    name: string;
    qty: number;
    unit_cents: number;
  }>(
    `select order_id, item_id, name, qty, unit_cents from preorder_order_lines
     where stand_id = $1 and order_id = any($2::uuid[])`,
    [standId, rows.map((r) => r.id)],
  );
  return rows.map((r) =>
    toOrder(
      r,
      lines
        .filter((l) => l.order_id === r.id)
        .map((l) => ({ itemId: l.item_id, name: l.name, qty: l.qty, unitCents: l.unit_cents })),
    ),
  );
}

export const itemInput = z.object({
  name: z.string().trim().min(1, "Give it a name").max(60),
  note: z.string().trim().max(160).default(""),
  category: z.enum(CATEGORIES).default("other"),
  priceType: z.enum(["fixed", "deposit"]),
  priceCents: z.number().int().min(0).max(MAX_PRICE_CENTS),
  finalPriceCents: z.number().int().min(0).max(MAX_PRICE_CENTS * 20).nullable().default(null),
  pricePerLbCents: z.number().int().min(0).max(MAX_PRICE_CENTS).nullable().default(null),
  qtyOffered: z.number().int().min(0).max(10_000),
  perOrderLimit: z.number().int().min(1).max(100).default(10),
  cutoffAt: z.string().datetime().nullable().default(null),
  productId: z.uuid().nullable().default(null),
  windowIds: z.array(z.uuid()).min(1, "Pick at least one pickup window"),
  open: z.boolean().default(true),
  complianceAck: z.boolean().default(false),
});

export const windowInput = z.object({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  place: z.string().trim().min(1).max(80).default("At the stand"),
  capacity: z.number().int().min(0).max(10_000),
});

const holding = (alias: string) =>
  `${alias}.stock_returned = false and (
     ${alias}.status in ('reserved','picked_up','no_show','paid_after_release')
     or (${alias}.status = 'held' and ${alias}.hold_expires_at > now() - interval '2 minutes')
   )`;

export async function releaseExpiredHolds(db: Db, standId: string) {
  await db.query(
    `update preorder_orders set status = 'expired'
     where stand_id = $1 and status = 'held'
       and hold_expires_at < now() - interval '2 minutes'`,
    [standId],
  );
}

export async function listItems(db: Db, standId: string): Promise<PreorderItem[]> {
  const rows = await db.query<ItemRow>(
    `select ${ITEM_COLS} from preorder_items where stand_id = $1 order by created_at`,
    [standId],
  );
  return rows.map(toItem);
}

export async function listWindows(db: Db, standId: string): Promise<PickupWindow[]> {
  const rows = await db.query<WindowRow>(
    `select id, stand_id, starts_at, ends_at, place, capacity, cancelled_at
     from pickup_windows where stand_id = $1 order by starts_at`,
    [standId],
  );
  return rows.map(toWindow);
}

export async function itemWindowIds(db: Db, standId: string, itemId: string): Promise<string[]> {
  const rows = await db.query<{ window_id: string }>(
    "select window_id from preorder_item_windows where stand_id = $1 and item_id = $2",
    [standId, itemId],
  );
  return rows.map((r) => r.window_id);
}

async function reservedQty(db: Db, standId: string, itemId: string): Promise<number> {
  const rows = await db.query<{ n: number }>(
    `select coalesce(sum(l.qty), 0)::int as n
     from preorder_order_lines l
     join preorder_orders o on o.id = l.order_id
     where l.stand_id = $1 and l.item_id = $2 and (${holding("o")})`,
    [standId, itemId],
  );
  return rows[0]?.n ?? 0;
}

async function reservedPlaces(db: Db, standId: string, windowId: string): Promise<number> {
  const rows = await db.query<{ n: number }>(
    `select count(*)::int as n from preorder_orders o
     where o.stand_id = $1 and o.window_id = $2 and (${holding("o")})`,
    [standId, windowId],
  );
  return rows[0]?.n ?? 0;
}

export async function itemAvailability(db: Db, standId: string, item: PreorderItem) {
  await releaseExpiredHolds(db, standId);
  const used = await reservedQty(db, standId, item.id);
  return Math.max(0, item.qtyOffered - used);
}

export async function windowPlacesLeft(db: Db, standId: string, window: PickupWindow) {
  await releaseExpiredHolds(db, standId);
  const used = await reservedPlaces(db, standId, window.id);
  return Math.max(0, window.capacity - used);
}

export async function reservedForProduct(db: Db, standId: string, productId: string) {
  await releaseExpiredHolds(db, standId);
  const rows = await db.query<{ n: number }>(
    `select coalesce(sum(l.qty), 0)::int as n
     from preorder_order_lines l
     join preorder_orders o on o.id = l.order_id
     join preorder_items i on i.id = l.item_id
     where l.stand_id = $1 and i.product_id = $2 and (${holding("o")})`,
    [standId, productId],
  );
  return rows[0]?.n ?? 0;
}

function assertItemRules(input: z.infer<typeof itemInput>) {
  if (input.priceType === "fixed" && input.priceCents < CARD_MINIMUM_CENTS) {
    throw new Error("Card payments need at least $0.50");
  }
  if (input.priceType === "deposit") {
    if (input.priceCents < CARD_MINIMUM_CENTS) throw new Error("A deposit must be at least $0.50");
    const byWeight = input.pricePerLbCents != null && input.pricePerLbCents > 0;
    const fixedFinal = input.finalPriceCents != null && input.finalPriceCents > 0;
    if (!byWeight && !fixedFinal) throw new Error("Set a final price or a price per pound");
    if (fixedFinal && input.priceCents >= input.finalPriceCents!) {
      throw new Error("The deposit must be less than the full price");
    }
  }
  if (REGULATED.includes(input.category) && input.open && !input.complianceAck) {
    throw new Error("Tick the acknowledgement before opening this item");
  }
}

export async function saveItem(
  db: Db,
  standId: string,
  input: unknown,
  id?: string,
): Promise<PreorderItem> {
  const p = itemInput.parse(input);
  assertItemRules(p);
  if (p.productId) {
    const prod = await db.query("select id from products where id = $1 and stand_id = $2", [
      p.productId,
      standId,
    ]);
    if (!prod[0]) throw new NotFound("That stand product isn't on this stand");
  }
  const windows = await db.query<{ id: string }>(
    "select id from pickup_windows where stand_id = $1 and id = any($2::uuid[]) and cancelled_at is null",
    [standId, p.windowIds],
  );
  if (windows.length !== p.windowIds.length) throw new Error("Pick pickup windows from this stand");

  return db.transaction(async (tx) => {
    const ackAt = REGULATED.includes(p.category) && p.complianceAck ? new Date().toISOString() : null;
    const ackVer = ackAt ? COMPLIANCE_ACK_VERSION : null;
    let itemId = id;
    if (id) {
      const rows = await tx.query<ItemRow>(
        `update preorder_items set product_id = $3, name = $4, note = $5, category = $6,
           price_type = $7, price_cents = $8, final_price_cents = $9, price_per_lb_cents = $10,
           qty_offered = $11, per_order_limit = $12, cutoff_at = $13, open = $14,
           compliance_ack_at = coalesce($15, compliance_ack_at),
           compliance_ack_version = coalesce($16, compliance_ack_version)
         where id = $1 and stand_id = $2 returning ${ITEM_COLS}`,
        [
          id,
          standId,
          p.productId,
          p.name,
          p.note,
          p.category,
          p.priceType,
          p.priceCents,
          p.priceType === "deposit" ? p.finalPriceCents : null,
          p.priceType === "deposit" ? p.pricePerLbCents : null,
          p.qtyOffered,
          p.perOrderLimit,
          p.cutoffAt,
          p.open,
          ackAt,
          ackVer,
        ],
      );
      if (!rows[0]) throw new NotFound();
      await tx.query("delete from preorder_item_windows where item_id = $1 and stand_id = $2", [
        id,
        standId,
      ]);
    } else {
      itemId = newId();
      await tx.query(
        `insert into preorder_items
           (id, stand_id, product_id, name, note, category, price_type, price_cents,
            final_price_cents, price_per_lb_cents, qty_offered, per_order_limit, cutoff_at,
            compliance_ack_at, compliance_ack_version, open)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          itemId,
          standId,
          p.productId,
          p.name,
          p.note,
          p.category,
          p.priceType,
          p.priceCents,
          p.priceType === "deposit" ? p.finalPriceCents : null,
          p.priceType === "deposit" ? p.pricePerLbCents : null,
          p.qtyOffered,
          p.perOrderLimit,
          p.cutoffAt,
          ackAt,
          ackVer,
          p.open,
        ],
      );
    }
    for (const wid of p.windowIds) {
      await tx.query(
        "insert into preorder_item_windows (stand_id, item_id, window_id) values ($1,$2,$3)",
        [standId, itemId, wid],
      );
    }
    const rows = await tx.query<ItemRow>(
      `select ${ITEM_COLS} from preorder_items where id = $1 and stand_id = $2`,
      [itemId, standId],
    );
    return toItem(rows[0]!);
  });
}

export async function saveWindow(
  db: Db,
  standId: string,
  input: unknown,
  id?: string,
): Promise<PickupWindow> {
  const p = windowInput.parse(input);
  if (new Date(p.endsAt) <= new Date(p.startsAt)) throw new Error("The window must end after it starts");
  if (id) {
    const rows = await db.query<WindowRow>(
      `update pickup_windows set starts_at = $3, ends_at = $4, place = $5, capacity = $6
       where id = $1 and stand_id = $2 and cancelled_at is null
       returning id, stand_id, starts_at, ends_at, place, capacity, cancelled_at`,
      [id, standId, p.startsAt, p.endsAt, p.place, p.capacity],
    );
    if (!rows[0]) throw new NotFound();
    return toWindow(rows[0]);
  }
  const rows = await db.query<WindowRow>(
    `insert into pickup_windows (id, stand_id, starts_at, ends_at, place, capacity)
     values ($1,$2,$3,$4,$5,$6)
     returning id, stand_id, starts_at, ends_at, place, capacity, cancelled_at`,
    [newId(), standId, p.startsAt, p.endsAt, p.place, p.capacity],
  );
  return toWindow(rows[0]!);
}

export async function cancelWindow(db: Db, standId: string, windowId: string) {
  const orders = await db.query<{ n: number }>(
    `select count(*)::int as n from preorder_orders
     where stand_id = $1 and window_id = $2 and status in ('held','reserved','paid_after_release')`,
    [standId, windowId],
  );
  if ((orders[0]?.n ?? 0) > 0) {
    throw new Error("Move or cancel the orders in this window first");
  }
  const rows = await db.query(
    "update pickup_windows set cancelled_at = now() where id = $1 and stand_id = $2 returning id",
    [windowId, standId],
  );
  if (!rows[0]) throw new NotFound();
}

export type PublicItem = PreorderItem & {
  left: number;
  windows: (PickupWindow & { placesLeft: number; full: boolean; pastCutoff: boolean })[];
};

export async function publicCatalog(db: Db, stand: Stand): Promise<PublicItem[]> {
  if (!preordersLiveForStand(stand)) return [];
  await releaseExpiredHolds(db, stand.id);
  const items = (await listItems(db, stand.id)).filter((i) => i.open);
  const windows = await listWindows(db, stand.id);
  const now = Date.now();
  const out: PublicItem[] = [];
  for (const item of items) {
    if (item.cutoffAt && item.cutoffAt.getTime() <= now) continue;
    if (REGULATED.includes(item.category) && !item.complianceAckAt) continue;
    const left = await itemAvailability(db, stand.id, item);
    if (left <= 0) continue;
    const ids = await itemWindowIds(db, stand.id, item.id);
    const wins = [];
    for (const w of windows.filter((x) => ids.includes(x.id) && !x.cancelledAt)) {
      const placesLeft = await windowPlacesLeft(db, stand.id, w);
      wins.push({
        ...w,
        placesLeft,
        full: placesLeft <= 0,
        pastCutoff: w.endsAt.getTime() <= now,
      });
    }
    if (!wins.some((w) => !w.full && !w.pastCutoff)) continue;
    out.push({ ...item, left, windows: wins });
  }
  return out;
}

async function uniquePickupCode(db: Db, standId: string): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = newPickupCode();
    const hit = await db.query(
      "select 1 from preorder_orders where stand_id = $1 and pickup_code = $2",
      [standId, code],
    );
    if (!hit[0]) return code;
  }
  throw new Error("Could not make a pickup code");
}

export const reserveInput = z.object({
  itemId: z.uuid(),
  qty: z.number().int().min(1).max(100),
  windowId: z.uuid(),
  buyerName: z.string().trim().min(1, "Enter your name").max(80),
  buyerEmail: z.string().trim().email("Enter an email").max(120),
  buyerPhone: z.string().trim().max(40).optional().default(""),
  buyerNote: z.string().trim().max(200).optional().default(""),
});

export class SoldOut extends Error {}
export class WindowFull extends Error {}

export async function createHold(
  db: Db,
  stand: Stand,
  input: unknown,
  opts: { source?: "buyer" | "farmer"; paidCents?: number; confirmedBy?: "owner" } = {},
): Promise<PreorderOrder> {
  if (stand.isDemo) throw new Error(DEMO_NO_RECORDS);
  if (!preordersLiveForStand(stand) && opts.source !== "farmer") {
    throw new NotFound("Preorders aren't open on this stand");
  }
  const p = reserveInput.parse(input);
  if (!(await allow(db, `preorder-hold:${stand.id}`, 30, 60))) {
    throw new RateLimited("This stand is very busy. Wait a minute and try again.");
  }

  return db.transaction(async (tx) => {
    await releaseExpiredHolds(tx, stand.id);
    const itemRows = await tx.query<ItemRow>(
      `select ${ITEM_COLS} from preorder_items where id = $1 and stand_id = $2 for update`,
      [p.itemId, stand.id],
    );
    const item = itemRows[0] ? toItem(itemRows[0]) : null;
    if (!item || !item.open) throw new NotFound("That item isn't open for preorder");
    if (item.cutoffAt && item.cutoffAt.getTime() <= Date.now()) {
      throw new SoldOut("Sorry, that just sold out");
    }
    if (p.qty > item.perOrderLimit) throw new Error(`You can order up to ${item.perOrderLimit}`);

    const winRows = await tx.query<WindowRow>(
      `select id, stand_id, starts_at, ends_at, place, capacity, cancelled_at
       from pickup_windows where id = $1 and stand_id = $2 for update`,
      [p.windowId, stand.id],
    );
    const window = winRows[0] ? toWindow(winRows[0]) : null;
    if (!window || window.cancelledAt) throw new WindowFull("That pickup time just filled up");
    const linked = await tx.query(
      "select 1 from preorder_item_windows where item_id = $1 and window_id = $2 and stand_id = $3",
      [item.id, window.id, stand.id],
    );
    if (!linked[0]) throw new Error("That pickup time isn't offered for this item");

    const left = item.qtyOffered - (await reservedQty(tx, stand.id, item.id));
    if (p.qty > left) throw new SoldOut("Sorry, that just sold out");
    const places = window.capacity - (await reservedPlaces(tx, stand.id, window.id));
    if (places < 1) throw new WindowFull("That pickup time just filled up");

    const due = item.priceCents * p.qty;
    const farmer = opts.source === "farmer";
    const [{ n }] = (await tx.query<{ n: number }>(
      "update stands set next_preorder_no = next_preorder_no + 1 where id = $1 returning next_preorder_no - 1 as n",
      [stand.id],
    )) as [{ n: number }];
    const id = newId();
    const token = newPreorderToken();
    const code = await uniquePickupCode(tx, stand.id);
    const holdUntil = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const status: OrderStatus = farmer ? "reserved" : "held";
    const paid = farmer ? (opts.paidCents ?? due) : 0;
    await tx.query(
      `insert into preorder_orders
         (id, stand_id, number, token, pickup_code, window_id, buyer_name, buyer_email, buyer_phone,
          buyer_note, status, due_now_cents, paid_cents, deposit, source, confirmed_by, hold_expires_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        id,
        stand.id,
        n,
        token,
        code,
        window.id,
        p.buyerName,
        p.buyerEmail,
        p.buyerPhone || null,
        p.buyerNote,
        status,
        due,
        paid,
        item.priceType === "deposit",
        farmer ? "farmer" : "buyer",
        farmer ? "owner" : null,
        farmer ? null : holdUntil,
      ],
    );
    await tx.query(
      `insert into preorder_order_lines (id, stand_id, order_id, item_id, name, qty, unit_cents)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [newId(), stand.id, id, item.id, item.name, p.qty, item.priceCents],
    );
    const rows = await tx.query<OrderRow>(
      `select ${ORDER_COLS} from preorder_orders where id = $1`,
      [id],
    );
    return (await withLines(tx, stand.id, rows))[0]!;
  });
}

export async function releaseHold(db: Db, orderId: string, standId: string) {
  await db.query(
    `update preorder_orders set status = 'expired'
     where id = $1 and stand_id = $2 and status = 'held'`,
    [orderId, standId],
  );
}

export async function orderByToken(
  db: Db,
  token: string,
): Promise<{ order: PreorderOrder; standId: string } | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const rows = await db.query<OrderRow>(`select ${ORDER_COLS} from preorder_orders where token = $1`, [
    token,
  ]);
  const r = rows[0];
  if (!r) return null;
  return { order: (await withLines(db, r.stand_id, [r]))[0]!, standId: r.stand_id };
}

export async function orderById(db: Db, standId: string, id: string): Promise<PreorderOrder | null> {
  const rows = await db.query<OrderRow>(
    `select ${ORDER_COLS} from preorder_orders where id = $1 and stand_id = $2`,
    [id, standId],
  );
  return rows[0] ? (await withLines(db, standId, rows))[0]! : null;
}

export async function listOrders(
  db: Db,
  standId: string,
  filter?: { windowId?: string; status?: string },
): Promise<PreorderOrder[]> {
  await releaseExpiredHolds(db, standId);
  const rows = await db.query<OrderRow>(
    `select ${ORDER_COLS} from preorder_orders
     where stand_id = $1
       and ($2::uuid is null or window_id = $2)
       and ($3::text is null or status = $3)
     order by created_at desc`,
    [standId, filter?.windowId ?? null, filter?.status ?? null],
  );
  return withLines(db, standId, rows);
}

export async function orderByPickupCode(
  db: Db,
  standId: string,
  code: string,
): Promise<PreorderOrder | null> {
  const clean = code.trim().toUpperCase().replace(/^HS-/, "");
  const rows = await db.query<OrderRow>(
    `select ${ORDER_COLS} from preorder_orders where stand_id = $1 and pickup_code = $2`,
    [standId, clean],
  );
  return rows[0] ? (await withLines(db, standId, rows))[0]! : null;
}

const COUNTS = new Set(["reserved", "paid_after_release", "no_show"]);

export async function markPickedUp(db: Db, standId: string, orderId: string) {
  const order = await orderById(db, standId, orderId);
  if (!order) throw new NotFound();
  if (order.status === "held" || order.status === "expired") {
    throw new Error("That order isn't paid yet");
  }
  if (order.status === "cancelled" || order.status === "refunded") {
    throw new Error("That order was cancelled");
  }
  if (order.status === "picked_up") return order;
  if (!COUNTS.has(order.status) && order.status !== "reserved") {
    throw new Error("That order can't be picked up");
  }
  await db.query(
    `update preorder_orders set status = 'picked_up', picked_up_at = now()
     where id = $1 and stand_id = $2`,
    [orderId, standId],
  );
  return (await orderById(db, standId, orderId))!;
}

export async function markNoShow(db: Db, standId: string, orderId: string) {
  const rows = await db.query(
    `update preorder_orders set status = 'no_show'
     where id = $1 and stand_id = $2 and status in ('reserved','paid_after_release') returning id`,
    [orderId, standId],
  );
  if (!rows[0]) throw new NotFound("Only a reserved order can be marked no-show");
}

export async function moveOrderWindow(db: Db, standId: string, orderId: string, windowId: string) {
  const win = await db.query(
    "select id from pickup_windows where id = $1 and stand_id = $2 and cancelled_at is null",
    [windowId, standId],
  );
  if (!win[0]) throw new NotFound("That pickup window isn't on this stand");
  const rows = await db.query(
    `update preorder_orders set window_id = $3, status = case when status = 'no_show' then 'reserved' else status end
     where id = $1 and stand_id = $2 and status in ('reserved','no_show','paid_after_release') returning id`,
    [orderId, standId, windowId],
  );
  if (!rows[0]) throw new NotFound();
}

export async function returnToStock(db: Db, standId: string, orderId: string) {
  await db.query(
    `update preorder_orders set stock_returned = true, status = case when status = 'no_show' then 'cancelled' else status end
     where id = $1 and stand_id = $2`,
    [orderId, standId],
  );
}

export async function requestCancel(db: Db, token: string, reason: string) {
  const found = await orderByToken(db, token);
  if (!found) throw new NotFound();
  if (!["reserved", "paid_after_release"].includes(found.order.status)) {
    throw new Error("This order can't be cancelled from here");
  }
  if (!(await allow(db, `preorder-cancel:${found.order.id}`, 5, 3600))) {
    throw new RateLimited("Too many cancel requests. Try again later.");
  }
  await db.query(
    `update preorder_orders set cancel_requested_at = now(), cancel_reason = $2
     where id = $1`,
    [found.order.id, reason.trim().slice(0, 200)],
  );
}

export async function declineCancel(db: Db, standId: string, orderId: string, note: string) {
  await db.query(
    `update preorder_orders set cancel_declined_at = now(), cancel_decline_note = $3,
       cancel_requested_at = null
     where id = $1 and stand_id = $2`,
    [orderId, standId, note.trim().slice(0, 200)],
  );
}

export async function markRefunded(db: Db, standId: string, orderId: string) {
  const order = await orderById(db, standId, orderId);
  if (!order) throw new NotFound();
  if (order.status === "picked_up") {
    await db.query(
      "update preorder_orders set status = 'refunded' where id = $1 and stand_id = $2",
      [orderId, standId],
    );
    return;
  }
  await db.query(
    `update preorder_orders set status = 'refunded', cancel_requested_at = null
     where id = $1 and stand_id = $2`,
    [orderId, standId],
  );
}

export async function cancelOrder(db: Db, standId: string, orderId: string) {
  const order = await orderById(db, standId, orderId);
  if (!order) throw new NotFound();
  if (order.status === "picked_up") throw new Error("A picked-up order stays on the list");
  await db.query(
    `update preorder_orders set status = 'cancelled' where id = $1 and stand_id = $2`,
    [orderId, standId],
  );
}

export function balanceFromWeight(
  weightLb: number,
  pricePerLbCents: number,
  depositPaidCents: number,
): { finalPriceCents: number; balanceCents: number; overpaid: boolean } {
  const finalPriceCents = Math.round(weightLb * pricePerLbCents);
  const balanceCents = Math.max(0, finalPriceCents - depositPaidCents);
  return { finalPriceCents, balanceCents, overpaid: depositPaidCents > finalPriceCents };
}

export async function setFinalPrice(
  db: Db,
  standId: string,
  orderId: string,
  input: { weightLb?: number; finalPriceCents?: number },
) {
  const order = await orderById(db, standId, orderId);
  if (!order) throw new NotFound();
  if (!order.deposit) throw new Error("This order was paid in full");
  const item = (
    await db.query<ItemRow>(`select ${ITEM_COLS} from preorder_items where id = $1 and stand_id = $2`, [
      order.lines[0]?.itemId,
      standId,
    ])
  )[0];
  if (!item) throw new NotFound();
  let finalPrice = input.finalPriceCents ?? null;
  const weight = input.weightLb ?? null;
  if (item.price_per_lb_cents && weight != null) {
    const math = balanceFromWeight(weight, item.price_per_lb_cents, order.paidCents);
    finalPrice = input.finalPriceCents ?? math.finalPriceCents;
  } else if (item.final_price_cents) {
    finalPrice = input.finalPriceCents ?? item.final_price_cents * (order.lines[0]?.qty ?? 1);
  }
  if (finalPrice == null) throw new Error("Enter a hanging weight or a final price");
  const balance = Math.max(0, finalPrice - order.paidCents);
  await db.query(
    `update preorder_orders set final_weight_lb = $3, final_price_cents = $4, balance_cents = $5
     where id = $1 and stand_id = $2`,
    [orderId, standId, weight, finalPrice, balance],
  );
  return (await orderById(db, standId, orderId))!;
}

export async function sendBalance(db: Db, standId: string, orderId: string) {
  const order = await orderById(db, standId, orderId);
  if (!order) throw new NotFound();
  if (order.finalPriceCents == null) throw new Error("Enter the final price first");
  const balance = Math.max(0, order.finalPriceCents - order.paidCents);
  await db.query(
    `update preorder_orders set balance_cents = $3, balance_status = $4
     where id = $1 and stand_id = $2`,
    [orderId, standId, balance, balance === 0 ? "waived" : "due"],
  );
}

export async function markBalanceOther(db: Db, standId: string, orderId: string) {
  const order = await orderById(db, standId, orderId);
  if (!order) throw new NotFound();
  if (order.balanceStatus !== "due") throw new Error("No balance is due");
  await db.query(
    `update preorder_orders set balance_status = 'paid_other',
       paid_cents = paid_cents + coalesce(balance_cents, 0)
     where id = $1 and stand_id = $2`,
    [orderId, standId],
  );
}

export async function retryHold(db: Db, stand: Stand, token: string): Promise<PreorderOrder> {
  const found = await orderByToken(db, token);
  if (!found || found.standId !== stand.id) throw new NotFound();
  if (found.order.status !== "expired" && found.order.status !== "held") {
    throw new Error("This order doesn't need a new hold");
  }
  const line = found.order.lines[0];
  if (!line) throw new NotFound();
  return createHold(db, stand, {
    itemId: line.itemId,
    qty: line.qty,
    windowId: found.order.windowId,
    buyerName: found.order.buyerName,
    buyerEmail: found.order.buyerEmail ?? "buyer@example.invalid",
    buyerPhone: found.order.buyerPhone ?? "",
    buyerNote: found.order.buyerNote,
  });
}

function csvCell(v: string | number): string {
  if (typeof v === "number") return String(v);
  let s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
const csvRow = (v: (string | number)[]) => v.map(csvCell).join(",");

export function preordersCsv(orders: PreorderOrder[], timeZone: string): string {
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
    csvRow([
      "order",
      "pickup_code",
      "status",
      "buyer",
      "item",
      "qty",
      "paid",
      "balance_due",
      "balance_status",
      "window_id",
      "created",
    ]),
  ];
  for (const o of orders) {
    const line = o.lines[0];
    out.push(
      csvRow([
        o.number,
        o.pickupCode,
        o.status,
        o.buyerName,
        line?.name ?? "",
        line?.qty ?? 0,
        (o.paidCents / 100).toFixed(2),
        o.balanceStatus === "due" ? ((o.balanceCents ?? 0) / 100).toFixed(2) : "",
        o.balanceStatus,
        o.windowId,
        fmt.format(o.createdAt).replace(",", ""),
      ]),
    );
  }
  return out.join("\r\n") + "\r\n";
}

export type PreorderTally = {
  receivedCardCents: number;
  receivedOtherCents: number;
  refundedCents: number;
  pickupsToday: number;
  pickedUp: number;
  balanceDue: number;
  flags: { kind: string; label: string }[];
};

export async function preorderTally(db: Db, stand: Stand, day: string): Promise<PreorderTally> {
  const paid = await db.query<{
    paid_cents: number;
    confirmed_by: string | null;
    status: string;
  }>(
    `select paid_cents, confirmed_by, status from preorder_orders
     where stand_id = $1 and (created_at at time zone $2)::date = $3::date
       and status in ('reserved','picked_up','no_show','paid_after_release','refunded')`,
    [stand.id, stand.timeZone, day],
  );
  let receivedCardCents = 0;
  let receivedOtherCents = 0;
  let refundedCents = 0;
  for (const r of paid) {
    if (r.status === "refunded") refundedCents += r.paid_cents;
    else if (r.confirmed_by === "stripe") receivedCardCents += r.paid_cents;
    else receivedOtherCents += r.paid_cents;
  }
  const pickups = await db.query<{ status: string; balance_status: string }>(
    `select o.status, o.balance_status from preorder_orders o
     join pickup_windows w on w.id = o.window_id
     where o.stand_id = $1 and (w.starts_at at time zone $2)::date = $3::date
       and o.status in ('reserved','picked_up','no_show','paid_after_release')`,
    [stand.id, stand.timeZone, day],
  );
  const flags: { kind: string; label: string }[] = [];
  const after = await db.query<{ n: number }>(
    `select count(*)::int as n from preorder_orders where stand_id = $1 and status = 'paid_after_release'`,
    [stand.id],
  );
  if ((after[0]?.n ?? 0) > 0) {
    flags.push({ kind: "paid_after_release", label: "Preorder paid after the hold ran out" });
  }
  const mismatch = await db.query<{ n: number }>(
    `select count(*)::int as n from preorder_checkouts where stand_id = $1 and status = 'amount_mismatch'`,
    [stand.id],
  );
  if ((mismatch[0]?.n ?? 0) > 0) {
    flags.push({ kind: "amount_mismatch", label: "Preorder payment amount didn't match" });
  }
  const cancels = await db.query<{ n: number }>(
    `select count(*)::int as n from preorder_orders
     where stand_id = $1 and cancel_requested_at is not null and status in ('reserved','paid_after_release')`,
    [stand.id],
  );
  if ((cancels[0]?.n ?? 0) > 0) {
    flags.push({ kind: "cancel_requested", label: "Cancel requests waiting" });
  }
  return {
    receivedCardCents,
    receivedOtherCents,
    refundedCents,
    pickupsToday: pickups.length,
    pickedUp: pickups.filter((p) => p.status === "picked_up").length,
    balanceDue: pickups.filter((p) => p.balance_status === "due").length,
    flags,
  };
}

export { HOLD_GRACE_MS };
