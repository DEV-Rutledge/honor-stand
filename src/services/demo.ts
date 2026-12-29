import type { Db } from "@/db";
import {
  DEMO_PRODUCTS,
  DEMO_SLUG,
  DEMO_STAND_ID,
  DEMO_STAND_NAME,
} from "@/lib/demo";
import { DEFAULT_SAVED_BRANDING } from "@/lib/branding";
import { hashKey, newOwnerKey } from "@/lib/keys";
import { EMPTY_PAYMENTS } from "@/lib/payments";
import { defaultSign } from "@/lib/sign";

/** Insert the sample stand if the slug is free. Never overwrite a farmer's stand. */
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
       values ($1, $2, $3, $4, $5, $6, $7, $8, true, '{}'::jsonb)`,
      [
        DEMO_STAND_ID,
        DEMO_SLUG,
        DEMO_STAND_NAME,
        "America/Chicago",
        hashKey(discardedKey),
        JSON.stringify({ ...EMPTY_PAYMENTS, cash: true }),
        JSON.stringify({
          ...defaultSign(DEMO_STAND_NAME),
          tagline: "Fresh from our farm",
        }),
        JSON.stringify(DEFAULT_SAVED_BRANDING),
      ],
    );
  } else {
    await db.query(
      `update stands
          set branding = $2,
              sign = coalesce(sign, '{}'::jsonb) || $3::jsonb
        where id = $1 and is_demo = true`,
      [
        existing[0].id,
        JSON.stringify(DEFAULT_SAVED_BRANDING),
        JSON.stringify({ tagline: "Fresh from our farm" }),
      ],
    );
  }
  const standId = existing[0]?.id ?? DEMO_STAND_ID;
  for (const [i, p] of DEMO_PRODUCTS.entries()) {
    await db.query(
      `insert into products (id, stand_id, name, price_cents, note, stock, sold_out, active, sort_order)
       values ($1, $2, $3, $4, $5, null, false, true, $6)
       on conflict (id) do nothing`,
      [p.id, standId, p.name, p.priceCents, p.note, i + 1],
    );
  }
  await cleanupDemoInvoices(db, standId);
}

/** Demo walkthrough invoices are short-lived; the stand has no owner to review them. */
export async function cleanupDemoInvoices(db: Db, standId: string): Promise<void> {
  await db.query(
    `delete from invoices
     where stand_id = $1 and created_at < now() - interval '1 day'`,
    [standId],
  );
}
