import { z } from "zod";
import type { Db } from "@/db";
import {
  brandingSaveSchema,
  DEFAULT_SAVED_BRANDING,
  parseBranding,
  type Branding,
} from "@/lib/branding";
import { asJsonObject } from "@/lib/json";
import { hashKey, keyMatches, newId, newOwnerKey, slugFor } from "@/lib/keys";
import { EMPTY_PAYMENTS, paymentsSchema, type Payments } from "@/lib/payments";
import { parseLiveSettings, type LiveSettings } from "@/lib/live";
import { parseSetup, type SetupRecord } from "@/lib/setup";
import { contrast, defaultSign, MIN_SIGN_CONTRAST, signSchema, type Sign } from "@/lib/sign";
import { allow } from "./rate-limit";

export interface Stand {
  id: string;
  slug: string;
  name: string;
  timeZone: string;
  payments: Payments;
  sign: Sign;
  branding: Branding;
  hasLogo: boolean;
  isDemo: boolean;
  setup: SetupRecord;
  hasSignPhoto: boolean;
  signPhotoUpdatedAt: string | null;
  preordersEnabled: boolean;
  preorderCancelNote: string;
  liveVersion: number;
  liveChangedAt: string;
  live: LiveSettings;
}

type Row = {
  id: string;
  slug: string;
  name: string;
  time_zone: string;
  payments: unknown;
  sign: unknown;
  branding: unknown;
  has_logo: boolean;
  is_demo: boolean;
  setup: unknown;
  has_sign_photo: boolean;
  sign_photo_updated_at: Date | string | null;
  preorders_enabled: boolean;
  preorder_cancel_note: string;
  live_version: number;
  live_changed_at: Date | string;
  live: unknown;
};

const COLS =
  "id, slug, name, time_zone, payments, sign, branding, logo is not null as has_logo, is_demo, setup, sign_photo is not null as has_sign_photo, sign_photo_updated_at, preorders_enabled, preorder_cancel_note, live_version, live_changed_at, live";

function toStand(r: Row): Stand {
  const p = paymentsSchema.safeParse(asJsonObject(r.payments));
  const s = signSchema.safeParse(asJsonObject(r.sign));
  const photoAt = r.sign_photo_updated_at;
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    timeZone: r.time_zone,
    payments: p.success ? p.data : EMPTY_PAYMENTS,
    sign: s.success ? s.data : defaultSign(r.name),
    branding: parseBranding(r.branding),
    hasLogo: r.has_logo,
    isDemo: !!r.is_demo,
    setup: parseSetup(r.setup),
    hasSignPhoto: r.has_sign_photo,
    signPhotoUpdatedAt: photoAt ? new Date(photoAt).toISOString() : null,
    preordersEnabled: !!r.preorders_enabled,
    preorderCancelNote: r.preorder_cancel_note ?? "",
    liveVersion: r.live_version ?? 0,
    liveChangedAt: new Date(r.live_changed_at ?? Date.now()).toISOString(),
    live: parseLiveSettings(r.live),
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
    `insert into stands (id, slug, name, time_zone, owner_key_hash, payments, sign, branding)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning ${COLS}`,
    [
      id,
      slugFor(name),
      name,
      validTimeZone(input.timeZone),
      hashKey(ownerKey),
      EMPTY_PAYMENTS,
      defaultSign(name),
      {},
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

export async function standById(db: Db, id: string): Promise<Stand | null> {
  const rows = await db.query<Row>(`select ${COLS} from stands where id = $1`, [id]);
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
  await db.query("update stands set payments = $2 where id = $1", [standId, p]);
  return p;
}

export async function updateSign(db: Db, standId: string, input: unknown): Promise<Sign> {
  const current = await standById(db, standId);
  // Stand sign saves omit kit keys; keep the farmer's last kit choices.
  const s = signSchema.parse({ ...(current?.sign ?? {}), ...asJsonObject(input) });
  await db.query("update stands set sign = $2 where id = $1", [standId, s]);
  return s;
}

export async function saveBranding(db: Db, stand: Stand, input: unknown): Promise<Stand> {
  const b = brandingSaveSchema.parse(input);
  const branding: Branding = { ...b.branding, saved: true };
  const sign: Sign = {
    ...stand.sign,
    tagline: b.tagline,
    taglineOverride: b.taglineOverride,
    useOwnColors: b.useOwnColors,
    showPhoto: b.showPhoto ?? stand.sign.showPhoto,
    bg: b.signBg ?? stand.sign.bg,
    fg: b.signFg ?? stand.sign.fg,
  };
  if (sign.useOwnColors && contrast(sign.bg, sign.fg) < MIN_SIGN_CONTRAST) {
    throw new z.ZodError([
      {
        code: "custom",
        path: ["signFg"],
        message:
          "Those two colors are too close to read from a distance. Pick colors with more contrast.",
      },
    ]);
  }
  await db.query("update stands set name = $2, branding = $3, sign = $4 where id = $1", [
    stand.id,
    standNameSchema.parse(b.name),
    branding,
    sign,
  ]);
  return (await standById(db, stand.id))!;
}

/** Clears colors, tagline override and sign photo choice. Keeps the logo. */
export async function resetBranding(db: Db, stand: Stand): Promise<Stand> {
  const sign: Sign = {
    ...stand.sign,
    taglineOverride: "",
    useOwnColors: false,
    showPhoto: true,
  };
  await db.query(
    `update stands
        set branding = $2,
            sign = $3,
            sign_photo = null,
            sign_photo_type = null,
            sign_photo_updated_at = null
      where id = $1`,
    [stand.id, DEFAULT_SAVED_BRANDING, sign],
  );
  return (await standById(db, stand.id))!;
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

export async function setSignPhoto(
  db: Db,
  standId: string,
  bytes: Uint8Array | null,
  type: string | null,
) {
  await db.query(
    `update stands
        set sign_photo = $2, sign_photo_type = $3, sign_photo_updated_at = $4
      where id = $1`,
    [standId, bytes ? Buffer.from(bytes) : null, type, bytes ? new Date().toISOString() : null],
  );
}

export async function getSignPhoto(
  db: Db,
  slug: string,
): Promise<{ bytes: Uint8Array; type: string; updatedAt: string | null } | null> {
  const rows = await db.query<{
    sign_photo: Uint8Array | null;
    sign_photo_type: string | null;
    sign_photo_updated_at: Date | string | null;
  }>("select sign_photo, sign_photo_type, sign_photo_updated_at from stands where slug = $1", [
    slug,
  ]);
  const r = rows[0];
  if (!r?.sign_photo || !r.sign_photo_type) return null;
  return {
    bytes: new Uint8Array(r.sign_photo),
    type: r.sign_photo_type,
    updatedAt: r.sign_photo_updated_at ? new Date(r.sign_photo_updated_at).toISOString() : null,
  };
}

/** Replaces the owner key; every device signed in with the old one is signed out. */
export async function rotateOwnerKey(db: Db, standId: string): Promise<string> {
  const key = newOwnerKey();
  await db.query("update stands set owner_key_hash = $2 where id = $1", [standId, hashKey(key)]);
  return key;
}

export async function deleteStand(db: Db, standId: string) {
  const { anonymizeStandFeedback } = await import("./feedback");
  await anonymizeStandFeedback(db, standId);
  await db.query("delete from stands where id = $1", [standId]);
}

/** Hand unlock until billing exists. Demo stands stay off. */
export async function setPreordersEnabled(db: Db, standId: string, enabled: boolean) {
  await db.query(
    "update stands set preorders_enabled = $2 where id = $1 and is_demo = false",
    [standId, enabled],
  );
}

export async function setPreorderCancelNote(db: Db, standId: string, note: string) {
  await db.query("update stands set preorder_cancel_note = $2 where id = $1", [
    standId,
    note.trim().slice(0, 280),
  ]);
}
