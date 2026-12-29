import { z } from "zod";
import type { Db } from "@/db";
import { newId } from "@/lib/keys";
import { listProducts } from "./products";

export type StockCount = {
  productId: string;
  productName: string;
  counted: number;
  expected: number;
  gap: number;
};

export const stockCountInput = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  counts: z
    .array(
      z.object({
        productId: z.uuid(),
        counted: z.number().int().min(0).max(100_000),
      }),
    )
    .max(60),
});

export async function saveStockCounts(
  db: Db,
  standId: string,
  input: unknown,
): Promise<StockCount[]> {
  const body = stockCountInput.parse(input);
  const products = await listProducts(db, standId, true);
  const tracked = new Map(products.filter((p) => p.stock !== null).map((p) => [p.id, p]));
  const out: StockCount[] = [];
  for (const c of body.counts) {
    const p = tracked.get(c.productId);
    if (!p || p.stock === null) continue;
    await db.query(
      `insert into stock_counts (id, stand_id, product_id, day, counted, expected)
       values ($1, $2, $3, $4, $5, $6)`,
      [newId(), standId, p.id, body.day, c.counted, p.stock],
    );
    out.push({
      productId: p.id,
      productName: p.name,
      counted: c.counted,
      expected: p.stock,
      gap: p.stock - c.counted,
    });
  }
  return out;
}

/** Latest count per product for a local day. */
export async function stockCountsForDay(
  db: Db,
  standId: string,
  day: string,
): Promise<StockCount[]> {
  const rows = await db.query<{
    product_id: string;
    name: string;
    counted: number;
    expected: number;
  }>(
    `select distinct on (c.product_id) c.product_id, p.name, c.counted, c.expected
     from stock_counts c
     join products p on p.id = c.product_id and p.stand_id = c.stand_id
     where c.stand_id = $1 and c.day = $2::date
     order by c.product_id, c.created_at desc`,
    [standId, day],
  );
  return rows.map((r) => ({
    productId: r.product_id,
    productName: r.name,
    counted: r.counted,
    expected: r.expected,
    gap: r.expected - r.counted,
  }));
}
