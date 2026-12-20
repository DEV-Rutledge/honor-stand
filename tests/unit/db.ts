import { PGlite } from "@electric-sql/pglite";
import { fromPglite, migrate, type Db } from "@/db";

/** A fresh, migrated in-memory Postgres for one test. */
export async function freshDb(): Promise<Db> {
  const db = fromPglite(new PGlite() as never);
  await migrate(db);
  return db;
}
