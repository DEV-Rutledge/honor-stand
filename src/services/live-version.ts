import type { Db } from "@/db";

/** Same-transaction bump when the public list or share card could change. */
export async function bumpLiveVersion(db: Db, standId: string): Promise<void> {
  await db.query(
    "update stands set live_version = live_version + 1, live_changed_at = now() where id = $1",
    [standId],
  );
}
