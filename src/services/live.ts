import type { Db } from "@/db";
import {
  availabilityLabel,
  availabilityOf,
  DEFAULT_LIVE,
  liveSettingsSchema,
  parseLiveSettings,
  publicCount,
  sortLiveItems,
  type LivePublic,
  type LiveSettings,
} from "@/lib/live";
import { listProducts } from "./products";
import { photoMetaForStand } from "./product-photos";
import { bumpLiveVersion } from "./live-version";
import { standById, standBySlug, type Stand } from "./stands";

export { bumpLiveVersion };

export async function saveLiveSettings(
  db: Db,
  standId: string,
  input: unknown,
): Promise<LiveSettings> {
  const next = liveSettingsSchema.parse(input);
  await db.transaction(async (tx) => {
    await tx.query("update stands set live = $2 where id = $1", [standId, JSON.stringify(next)]);
    await bumpLiveVersion(tx, standId);
  });
  return next;
}

export async function livePublicBySlug(
  db: Db,
  slug: string,
): Promise<(LivePublic & { stand: Stand }) | null> {
  const stand = await standBySlug(db, slug);
  if (!stand) return null;
  return { stand, ...(await livePublicForStand(db, stand)) };
}

export async function livePublicForStand(db: Db, stand: Stand): Promise<LivePublic> {
  const fresh = (await standById(db, stand.id)) ?? stand;
  const settings = fresh.live ?? DEFAULT_LIVE;
  const [products, photos] = await Promise.all([
    listProducts(db, fresh.id),
    photoMetaForStand(db, fresh.id),
  ]);
  const items = sortLiveItems(
    products.map((p) => {
      const photo = photos.get(p.id) ?? null;
      const count = publicCount(p, settings.showCounts);
      return {
        id: p.id,
        name: p.name,
        priceCents: p.priceCents,
        note: p.note,
        hasPhoto: !!photo,
        photoVersion: photo,
        availability: availabilityOf(p),
        label: availabilityLabel(p, settings.showCounts),
        ...(count !== undefined ? { count } : {}),
      };
    }),
  );
  return {
    version: fresh.liveVersion,
    changedAt: fresh.liveChangedAt,
    closed: settings.closed,
    showCounts: settings.showCounts,
    items,
  };
}

/** Strip anything that is not already public. Used by the JSON endpoint. */
export function publicLiveJson(live: LivePublic): LivePublic {
  return {
    version: live.version,
    changedAt: live.changedAt,
    closed: live.closed,
    showCounts: live.showCounts,
    items: live.items.map((item) => {
      const row: LivePublic["items"][number] = {
        id: item.id,
        name: item.name,
        priceCents: item.priceCents,
        note: item.note,
        hasPhoto: item.hasPhoto,
        photoVersion: item.photoVersion,
        availability: item.availability,
        label: item.label,
      };
      if (live.showCounts && item.count !== undefined) row.count = item.count;
      return row;
    }),
  };
}

export { parseLiveSettings };
