import type { Db } from "@/db";

/**
 * Counts events per bucket in the database (works across serverless instances).
 * Returns false, and records nothing, once `max` events happened in the last `windowSeconds`.
 */
export async function allow(
  db: Db,
  bucket: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(hashtext($1))", [bucket]);
    const [{ n }] = (await tx.query<{ n: number }>(
      "select count(*)::int as n from rate_events where bucket = $1 and at > now() - make_interval(secs => $2)",
      [bucket, windowSeconds],
    )) as [{ n: number }];
    if (n >= max) return false;
    await tx.query("insert into rate_events (bucket) values ($1)", [bucket]);
    // Housekeeping: drop this bucket's old events.
    await tx.query("delete from rate_events where bucket = $1 and at < now() - interval '1 day'", [
      bucket,
    ]);
    return true;
  });
}
