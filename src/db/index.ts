import { MIGRATIONS } from "./migrations";

/** The only database surface the services use. Parameters are always bound ($1, $2...), never concatenated. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

type PgliteLike = {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
  transaction<T>(
    fn: (tx: { query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> }) => Promise<T>,
  ): Promise<T>;
};

export function fromPglite(pg: PgliteLike): Db {
  const wrap = (q: { query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> }): Db => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await q.query<T>(sql, params)).rows,
    transaction: (fn) => fn(wrap(q)), // already inside a transaction: nest flat
  });
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows,
    transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))),
  };
}

/** Applies pending migrations once, serialized by an advisory lock so parallel cold starts don't race. */
export async function migrate(db: Db): Promise<void> {
  await db.query(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  await db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(7316402)");
    const done = new Set(
      (await tx.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name),
    );
    for (const m of MIGRATIONS) {
      if (done.has(m.name)) continue;
      for (const stmt of m.sql
        .split(/;\s*$/m)
        .map((s) => s.trim())
        .filter(Boolean))
        await tx.query(stmt);
      await tx.query("insert into schema_migrations (name) values ($1)", [m.name]);
    }
  });
  const { seedDemoStand } = await import("@/services/demo");
  await seedDemoStand(db);
}

async function connect(url: string): Promise<Db> {
  if (url.startsWith("pglite:")) {
    // In-process Postgres for tests and local dev. "pglite:memory" or "pglite:<dir>".
    const { PGlite } = await import("@electric-sql/pglite");
    const where = url.slice("pglite:".length);
    const pg = new PGlite(where === "memory" ? undefined : where);
    return fromPglite(pg as unknown as PgliteLike);
  }
  const { default: postgres } = await import("postgres");
  // prepare: false works behind transaction-mode poolers (Neon, Supabase pooler).
  const sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20 });
  type Unsafe = { unsafe(text: string, params?: never[]): Promise<unknown> };
  const wrap = (
    q: Unsafe,
    begin?: (fn: (tx: Unsafe) => Promise<unknown>) => Promise<unknown>,
  ): Db => ({
    query: async <T>(text: string, params: unknown[] = []) =>
      (await q.unsafe(text, params as never[])) as T[],
    transaction: <T>(fn: (tx: Db) => Promise<T>) =>
      begin ? (begin((tx) => fn(wrap(tx))) as Promise<T>) : fn(wrap(q)),
  });
  return wrap(sql as unknown as Unsafe, (fn) => sql.begin((tx) => fn(tx as unknown as Unsafe)));
}

const g = globalThis as unknown as { __honorStandDb?: Promise<Db> };

/** One database per server process, shared across route bundles, migrated before first use. */
export function getDb(): Promise<Db> {
  g.__honorStandDb ??= (async () => {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const db = await connect(url);
    await migrate(db);
    return db;
  })().catch((e) => {
    g.__honorStandDb = undefined; // retry on the next request instead of caching a failure
    throw e;
  });
  return g.__honorStandDb;
}
