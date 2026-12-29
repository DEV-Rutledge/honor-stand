import { z } from "zod";
import type { Db } from "@/db";
import { hashKey, keyMatches, newId, newOwnerKey, slugFor } from "@/lib/keys";
import { EMPTY_PAYMENTS, paymentsSchema, type Payments } from "@/lib/payments";
import { parseSetup, type SetupRecord } from "@/lib/setup";
import { defaultSign, signSchema, type Sign } from "@/lib/sign";
import { allow } from "./rate-limit";

export interface Stand {
  id: string;
  slug: string;
  name: string;
  timeZone: string;
  payments: Payments;
  sign: Sign;
  hasLogo: boolean;
  isDemo: boolean;
  setup: SetupRecord;
}

type Row = {
  id: string;
  slug: string;
  name: string;
  time_zone: string;
  payments: unknown;
  sign: unknown;
  has_logo: boolean;
  is_demo: boolean;
  setup: unknown;
};

const COLS =
  "id, slug, name, time_zone, payments, sign, logo is not null as has_logo, is_demo, setup";

function toStand(r: Row): Stand {
  const p = paymentsSchema.safeParse(r.payments);
  const s = signSchema.safeParse(r.sign);
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    timeZone: r.time_zone,
    payments: p.success ? p.data : EMPTY_PAYMENTS,
    sign: s.success ? s.data : defaultSign(r.name),
    hasLogo: r.has_logo,
    isDemo: !!r.is_demo,
    setup: parseSetup(r.setup),
  };
}

export const standNameSchema = z.string().trim().min(1, "Give your stand a name").max(60);

export function validTimeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "America/Chicago";
  }
}

export class RateLimited extends Error {}

/** Creates a stand and returns its owner key. The key is never stored, only its hash. */
export async function createStand(
  db: Db,
  input: { name: string; timeZone: string; clientId: string },
): Promise<{ stand: Stand; ownerKey: string }> {
  const name = standNameSchema.parse(input.name);
  if (!(await allow(db, `stand-create:${hashKey(input.clientId)}`, 5, 3600))) {
    throw new RateLimited("Too many new stands from this network. Try again in an hour.");
  }
  const ownerKey = newOwnerKey();
  const id = newId();
  const rows = await db.query<Row>(
    `insert into stands (id, slug, name, time_zone, owner_key_hash, payments, sign)
     values ($1, $2, $3, $4, $5, $6, $7) returning ${COLS}`,
    [
      id,
      slugFor(name),
      name,
      validTimeZone(input.timeZone),
      hashKey(ownerKey),
      JSON.stringify(EMPTY_PAYMENTS),
      JSON.stringify(defaultSign(name)),
    ],
  );
  return { stand: toStand(rows[0]!), ownerKey };
}

/** Owner credential: "<standId>.<key>". Returns the stand only when the key matches. */
export async function authenticate(db: Db, credential: string | undefined): Promise<Stand | null> {
  if (!credential) return null;
  const dot = credential.indexOf(".");
  if (dot < 0) return null;
  const id = credential.slice(0, dot);
  const key = credential.slice(dot + 1);
  if (!z.uuid().safeParse(id).success || key.length < 20 || key.length > 100) return null;
  const rows = await db.query<Row & { owner_key_hash: string }>(
    `select ${COLS}, owner_key_hash from stands where id = $1`,
    [id],
  );
  const r = rows[0];
  if (!r || r.is_demo) return null;
  return keyMatches(key, r.owner_key_hash) ? toStand(r) : null;
}

export async function standBySlug(db: Db, slug: string): Promise<Stand | null> {
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return null;
  const rows = await db.query<Row>(`select ${COLS} from stands where slug = $1`, [slug]);
  return rows[0] ? toStand(rows[0]) : null;
}

export async function updateStandName(db: Db, standId: string, name: string, timeZone: string) {
  await db.query("update stands set name = $2, time_zone = $3 where id = $1", [
    standId,
    standNameSchema.parse(name),
    validTimeZone(timeZone),
  ]);
}

export async function updatePayments(db: Db, standId: string, input: unknown): Promise<Payments> {
  const p = paymentsSchema.parse(input);
  await db.query("update stands set payments = $2 where id = $1", [standId, JSON.stringify(p)]);
  return p;
}

export async function updateSign(db: Db, standId: string, input: unknown): Promise<Sign> {
  const s = signSchema.parse(input);
  await db.query("update stands set sign = $2 where id = $1", [standId, JSON.stringify(s)]);
  return s;
}

export async function setLogo(
  db: Db,
  standId: string,
  bytes: Uint8Array | null,
  type: string | null,
) {
  await db.query("update stands set logo = $2, logo_type = $3 where id = $1", [
    standId,
    bytes ? Buffer.from(bytes) : null,
    type,
  ]);
}

export async function getLogo(
  db: Db,
  slug: string,
): Promise<{ bytes: Uint8Array; type: string } | null> {
  const rows = await db.query<{ logo: Uint8Array | null; logo_type: string | null }>(
    "select logo, logo_type from stands where slug = $1",
    [slug],
  );
  const r = rows[0];
  return r?.logo && r.logo_type ? { bytes: new Uint8Array(r.logo), type: r.logo_type } : null;
}

/** Replaces the owner key; every device signed in with the old one is signed out. */
export async function rotateOwnerKey(db: Db, standId: string): Promise<string> {
  const key = newOwnerKey();
  await db.query("update stands set owner_key_hash = $2 where id = $1", [standId, hashKey(key)]);
  return key;
}

export async function deleteStand(db: Db, standId: string) {
  await db.query("delete from stands where id = $1", [standId]);
}
