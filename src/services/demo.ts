import type { Db } from "@/db";
import {
  DEMO_PRODUCTS,
  DEMO_SLUG,
  DEMO_STAND_ID,
  DEMO_STAND_NAME,
  DEMO_TAGLINE,
} from "@/lib/demo";
import { DEFAULT_SAVED_BRANDING } from "@/lib/branding";
import { hashKey, newOwnerKey } from "@/lib/keys";
import { EMPTY_PAYMENTS } from "@/lib/payments";
import { defaultSign } from "@/lib/sign";

const DEMO_SIGN = {
  ...defaultSign(DEMO_STAND_NAME),
  tagline: DEMO_TAGLINE,
};

/** Insert the sample stand if the slug is free. Refresh branding on the existing demo row only. */
export async function seedDemoStand(db: Db): Promise<void> {
  const existing = await db.query<{ id: string; is_demo: boolean }>(
    "select id, is_demo from stands where slug = $1",
    [DEMO_SLUG],
  );
  if (existing[0] && !existing[0].is_demo) {
    console.error(
      "Skipping demo stand seed: slug sunny-acres is already used by a non-demo stand",
    );
    return;
  }
  if (!existing[0]) {
    const discardedKey = newOwnerKey();
    await db.query(
      `insert into stands (id, slug, name, time_zone, owner_key_hash, payments, sign, branding, is_demo, setup)
       values ($1, $2, $3, $4, $5, $6, $7, $8, true, $9)`,
      [
        DEMO_STAND_ID,
        DEMO_SLUG,
        DEMO_STAND_NAME,
        "America/Chicago",
        hashKey(discardedKey),
        { ...EMPTY_PAYMENTS, cash: true },
        DEMO_SIGN,
        DEFAULT_SAVED_BRANDING,
        {},
      ],
    );
  } else {
    await db.query(
      `update stands
          set branding = $2,
              sign = (
                case jsonb_typeof(sign)
                  when 'string' then coalesce((sign #>> '{}')::jsonb, '{}'::jsonb)
                  when 'object' then sign
                  else '{}'::jsonb
                end
              ) || $3::jsonb
        where id = $1 and slug = $4 and is_demo = true`,
      [existing[0].id, DEFAULT_SAVED_BRANDING, { tagline: DEMO_TAGLINE }, DEMO_SLUG],
    );
  }
  const standId = existing[0]?.id ?? DEMO_STAND_ID;
  for (const [i, p] of DEMO_PRODUCTS.entries()) {
    await db.query(
      `insert into products (id, stand_id, name, price_cents, note, stock, sold_out, active, sort_order, category, category_label)
       values ($1, $2, $3, $4, $5, null, false, true, $6, $7, null)
       on conflict (id) do update set
         category = excluded.category,
         category_label = excluded.category_label
       where products.stand_id = excluded.stand_id`,
      [p.id, standId, p.name, p.priceCents, p.note, i + 1, p.category],
    );
  }
  await cleanupDemoInvoices(db, standId);
}

/** Demo stands never keep invoices, sales, or holds. Safe to call on every visit. */
export async function cleanupDemoInvoices(db: Db, standId: string): Promise<void> {
  const demo = await db.query<{ is_demo: boolean }>("select is_demo from stands where id = $1", [
    standId,
  ]);
  if (!demo[0]?.is_demo) return;
  await db.query("delete from invoice_lines where stand_id = $1", [standId]);
  await db.query("delete from stripe_checkouts where stand_id = $1", [standId]);
  await db.query("delete from invoices where stand_id = $1", [standId]);
  await db.query("delete from preorder_checkouts where stand_id = $1", [standId]);
  await db.query("delete from preorder_order_lines where stand_id = $1", [standId]);
  await db.query("delete from preorder_orders where stand_id = $1", [standId]);
  await db.query("delete from stock_counts where stand_id = $1", [standId]);
  await db.query("delete from buyer_customers where stand_id = $1", [standId]);
}
