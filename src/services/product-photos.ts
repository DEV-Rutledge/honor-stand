import type { Db } from "@/db";
import { bumpLiveVersion } from "./live-version";
import { NotFound } from "./products";

export async function photoMetaForStand(db: Db, standId: string): Promise<Map<string, string>> {
  const rows = await db.query<{ product_id: string; updated_at: Date | string }>(
    "select product_id, updated_at from product_photos where stand_id = $1",
    [standId],
  );
  return new Map(rows.map((r) => [r.product_id, new Date(r.updated_at).toISOString()]));
}

export async function setProductPhoto(
  db: Db,
  standId: string,
  productId: string,
  bytes: Uint8Array | null,
  type: string | null,
): Promise<void> {
  await db.transaction(async (tx) => {
    const owned = await tx.query("select id from products where id = $1 and stand_id = $2", [
      productId,
      standId,
    ]);
    if (!owned[0]) throw new NotFound();
    if (!bytes || !type) {
      await tx.query("delete from product_photos where product_id = $1 and stand_id = $2", [
        productId,
        standId,
      ]);
    } else {
      await tx.query(
        `insert into product_photos (product_id, stand_id, bytes, type, updated_at)
         values ($1, $2, $3, $4, now())
         on conflict (product_id) do update
           set bytes = excluded.bytes, type = excluded.type, updated_at = now(), stand_id = excluded.stand_id`,
        [productId, standId, Buffer.from(bytes), type],
      );
    }
    await bumpLiveVersion(tx, standId);
  });
}

/** Photos of active products on existing stands only. */
export async function getPublicProductPhoto(
  db: Db,
  productId: string,
): Promise<{ bytes: Uint8Array; type: string; updatedAt: string } | null> {
  const rows = await db.query<{
    bytes: Uint8Array;
    type: string;
    updated_at: Date | string;
  }>(
    `select ph.bytes, ph.type, ph.updated_at
       from product_photos ph
       join products p on p.id = ph.product_id
       join stands s on s.id = ph.stand_id
      where ph.product_id = $1 and p.active and p.stand_id = ph.stand_id`,
    [productId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    bytes: new Uint8Array(r.bytes),
    type: r.type,
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}
