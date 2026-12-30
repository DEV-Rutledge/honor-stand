import { z } from "zod";
import type { Db } from "@/db";
import { newId } from "@/lib/keys";
import { MAX_PRICE_CENTS } from "@/lib/money";
import { PRODUCT_CATEGORY_IDS, type ProductCategoryId } from "@/lib/stand-sections";
import { bumpLiveVersion } from "./live-version";

export interface Product {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  stock: number | null;
  soldOut: boolean;
  active: boolean;
  sortOrder: number;
  category: ProductCategoryId | null;
  categoryLabel: string | null;
}

export const MAX_PRODUCTS = 60;

export const productInput = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(40, "Keep names under 40 characters"),
    priceCents: z.number().int().min(0).max(MAX_PRICE_CENTS),
    note: z.string().trim().max(80).default(""),
    stock: z.number().int().min(-10_000).max(100_000).nullable().default(null),
    soldOut: z.boolean().default(false),
    category: z.enum(PRODUCT_CATEGORY_IDS).nullable().optional().default(null),
    categoryLabel: z.string().trim().max(40).nullable().optional().default(null),
  })
  .superRefine((p, ctx) => {
    if (p.category === "custom" && !p.categoryLabel) {
      ctx.addIssue({
        code: "custom",
        message: "Give the custom section a name",
        path: ["categoryLabel"],
      });
    }
  });
export type ProductInput = z.input<typeof productInput>;

type Row = {
  id: string;
  name: string;
  price_cents: number;
  note: string;
  stock: number | null;
  sold_out: boolean;
  active: boolean;
  sort_order: number;
  category: string | null;
  category_label: string | null;
};
const COLS =
  "id, name, price_cents, note, stock, sold_out, active, sort_order, category, category_label";
const toProduct = (r: Row): Product => ({
  id: r.id,
  name: r.name,
  priceCents: r.price_cents,
  note: r.note,
  stock: r.stock,
  soldOut: r.sold_out,
  active: r.active,
  sortOrder: r.sort_order,
  category: (r.category as ProductCategoryId | null) ?? null,
  categoryLabel: r.category_label,
});

function storedCategory(p: { category: ProductCategoryId | null; categoryLabel: string | null }) {
  if (!p.category) return { category: null, categoryLabel: null };
  if (p.category === "custom") return { category: "custom" as const, categoryLabel: p.categoryLabel };
  return { category: p.category, categoryLabel: null };
}

/** What a buyer sees as unavailable: marked sold out, or tracked stock at or below zero. */
export const isSoldOut = (p: { stock: number | null; soldOut: boolean }) =>
  p.soldOut || (p.stock !== null && p.stock <= 0);

export async function listProducts(
  db: Db,
  standId: string,
  includeHidden = false,
): Promise<Product[]> {
  const rows = await db.query<Row>(
    `select ${COLS} from products where stand_id = $1 ${includeHidden ? "" : "and active"} order by sort_order, created_at`,
    [standId],
  );
  return rows.map(toProduct);
}

export async function addProduct(db: Db, standId: string, input: ProductInput): Promise<Product> {
  const p = productInput.parse(input);
  return db.transaction(async (tx) => {
    const [{ n, max }] = (await tx.query<{ n: number; max: number | null }>(
      "select count(*)::int as n, max(sort_order) as max from products where stand_id = $1 and active",
      [standId],
    )) as [{ n: number; max: number | null }];
    if (n >= MAX_PRODUCTS) throw new Error(`A stand can have up to ${MAX_PRODUCTS} products`);
    const cat = storedCategory(p);
    const rows = await tx.query<Row>(
      `insert into products (id, stand_id, name, price_cents, note, stock, sold_out, sort_order, category, category_label)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning ${COLS}`,
      [
        newId(),
        standId,
        p.name,
        p.priceCents,
        p.note,
        p.stock,
        p.soldOut,
        (max ?? 0) + 1,
        cat.category,
        cat.categoryLabel,
      ],
    );
    await bumpLiveVersion(tx, standId);
    return toProduct(rows[0]!);
  });
}

/** Price and stock changes are live for buyers on their next page load. Past invoices keep their own prices. */
export async function updateProduct(
  db: Db,
  standId: string,
  id: string,
  input: ProductInput,
): Promise<Product> {
  const p = productInput.parse(input);
  return db.transaction(async (tx) => {
    const cat = storedCategory(p);
    const rows = await tx.query<Row>(
      `update products set name = $3, price_cents = $4, note = $5, stock = $6, sold_out = $7,
              category = $8, category_label = $9
       where id = $1 and stand_id = $2 returning ${COLS}`,
      [id, standId, p.name, p.priceCents, p.note, p.stock, p.soldOut, cat.category, cat.categoryLabel],
    );
    if (!rows[0]) throw new NotFound();
    await bumpLiveVersion(tx, standId);
    return toProduct(rows[0]);
  });
}

export async function setHidden(db: Db, standId: string, id: string, hidden: boolean) {
  await db.transaction(async (tx) => {
    const rows = await tx.query(
      "update products set active = $3 where id = $1 and stand_id = $2 returning id",
      [id, standId, !hidden],
    );
    if (!rows[0]) throw new NotFound();
    await bumpLiveVersion(tx, standId);
  });
}

export async function moveProduct(db: Db, standId: string, id: string, direction: -1 | 1) {
  await db.transaction(async (tx) => {
    const list = await listProducts(tx, standId);
    const i = list.findIndex((p) => p.id === id);
    const a = list[i];
    const b = list[i + direction];
    if (!a || !b) return;
    await tx.query("update products set sort_order = $3 where id = $1 and stand_id = $2", [
      a.id,
      standId,
      b.sortOrder,
    ]);
    await tx.query("update products set sort_order = $3 where id = $1 and stand_id = $2", [
      b.id,
      standId,
      a.sortOrder,
    ]);
    await bumpLiveVersion(tx, standId);
  });
}

export class NotFound extends Error {}
