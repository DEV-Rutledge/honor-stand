import { z } from "zod";
import type { Db } from "@/db";
import {
  allowOwnerPath,
  cleanFeedbackText,
  FEEDBACK_KINDS,
  FEEDBACK_SOURCES,
  FEEDBACK_STATUSES,
  FEEDBACK_TIERS,
  type FeedbackKind,
  type FeedbackSource,
  type FeedbackStatus,
  type FeedbackTier,
} from "@/lib/feedback";
import { hashKey, newId } from "@/lib/keys";
import { NotFound } from "./products";
import { allow } from "./rate-limit";
import { RateLimited, type Stand } from "./stands";

export interface Feedback {
  id: string;
  standId: string | null;
  standName: string | null;
  source: FeedbackSource;
  kind: FeedbackKind;
  tierPref: FeedbackTier;
  message: string;
  pagePath: string | null;
  contactOk: boolean;
  contact: string | null;
  status: FeedbackStatus;
  adminNote: string;
  createdAt: Date;
  updatedAt: Date;
}

type Row = {
  id: string;
  stand_id: string | null;
  stand_name: string | null;
  source: FeedbackSource;
  kind: FeedbackKind;
  tier_pref: FeedbackTier;
  message: string;
  page_path: string | null;
  contact_ok: boolean;
  contact: string | null;
  status: FeedbackStatus;
  admin_note: string;
  created_at: Date | string;
  updated_at: Date | string;
};

const COLS = `id, stand_id, stand_name, source, kind, tier_pref, message, page_path, contact_ok, contact, status, admin_note, created_at, updated_at`;

function toFeedback(r: Row): Feedback {
  return {
    id: r.id,
    standId: r.stand_id,
    standName: r.stand_name,
    source: r.source,
    kind: r.kind,
    tierPref: r.tier_pref,
    message: r.message,
    pagePath: r.page_path,
    contactOk: r.contact_ok,
    contact: r.contact,
    status: r.status,
    adminNote: r.admin_note,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

export const ownerFeedbackSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  tierPref: z.enum(FEEDBACK_TIERS).optional().default("unsure"),
  message: z.string(),
  contactOk: z.boolean().optional().default(false),
  contact: z.string().max(120, "Contact can be at most 120 characters").optional(),
  pagePath: z.string().max(200).optional(),
  website: z.string().optional(),
});

export type FeedbackFilters = {
  status?: FeedbackStatus[];
  kind?: FeedbackKind;
  tierPref?: FeedbackTier;
  stand?: string;
  from?: string;
  to?: string;
  q?: string;
  contactOk?: boolean;
  page?: number;
};

export const PAGE_SIZE = 50;

function csvCell(v: string | number | boolean): string {
  if (typeof v === "number") return String(v);
  const raw = typeof v === "boolean" ? (v ? "true" : "false") : v;
  let s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
const csvRow = (v: (string | number | boolean)[]) => v.map(csvCell).join(",");

export async function submitOwnerFeedback(
  db: Db,
  stand: Stand,
  input: unknown,
  clientId: string,
): Promise<{ stored: boolean }> {
  const parsed = ownerFeedbackSchema.parse(input);
  if (parsed.website && parsed.website.trim() !== "") return { stored: false };

  const message = cleanFeedbackText(parsed.message);
  if (message.length < 3)
    throw new z.ZodError([
      { code: "custom", path: ["message"], message: "Write at least 3 characters" },
    ]);
  if (message.length > 2000)
    throw new z.ZodError([
      { code: "custom", path: ["message"], message: "Keep the message to 2,000 characters" },
    ]);

  const contactOk = parsed.contactOk === true;
  const contact = contactOk ? cleanFeedbackText(parsed.contact ?? "").slice(0, 120) || null : null;
  const kind = parsed.kind;
  const tierPref = kind === "praise" ? "unsure" : parsed.tierPref;
  const pagePath = allowOwnerPath(parsed.pagePath);

  const dup = await db.query<{ id: string }>(
    `select id from feedback
      where stand_id = $1 and message = $2 and created_at > now() - interval '10 minutes'
      limit 1`,
    [stand.id, message],
  );
  if (dup[0]) return { stored: true };

  const net = hashKey(clientId);
  if (!(await allow(db, `feedback-stand-hour:${stand.id}`, 5, 3600)))
    throw new RateLimited("You've sent several notes recently. Try again later.");
  if (!(await allow(db, `feedback-stand-day:${stand.id}`, 20, 86400)))
    throw new RateLimited("You've sent several notes recently. Try again later.");
  if (!(await allow(db, `feedback-net:${net}`, 10, 3600)))
    throw new RateLimited("You've sent several notes recently. Try again later.");
  if (!(await allow(db, "feedback-global", 300, 3600)))
    throw new RateLimited("You've sent several notes recently. Try again later.");

  await db.query(
    `insert into feedback (id, stand_id, stand_name, source, kind, tier_pref, message, page_path, contact_ok, contact)
     values ($1, $2, $3, 'owner', $4, $5, $6, $7, $8, $9)`,
    [newId(), stand.id, stand.name, kind, tierPref, message, pagePath, contactOk, contact],
  );
  return { stored: true };
}

/** Keep the note for planning, but drop the stand's name, id and contact. */
export async function anonymizeStandFeedback(db: Db, standId: string) {
  await db.query(
    `update feedback
        set stand_id = null, stand_name = null, contact = null, contact_ok = false, updated_at = now()
      where stand_id = $1`,
    [standId],
  );
}

function where(filters: FeedbackFilters): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    clauses.push(sql.replace("?", `$${params.length}`));
  };
  if (filters.status?.length) add("status = any(?::text[])", filters.status);
  if (filters.kind) add("kind = ?", filters.kind);
  if (filters.tierPref) add("tier_pref = ?", filters.tierPref);
  if (filters.stand) add("stand_name ilike ?", `%${filters.stand}%`);
  if (filters.from) add("created_at >= ?::date", filters.from);
  if (filters.to) add("created_at < (?::date + interval '1 day')", filters.to);
  if (filters.q) {
    params.push(`%${filters.q}%`);
    const i = params.length;
    clauses.push(`(message ilike $${i} or admin_note ilike $${i})`);
  }
  if (filters.contactOk) clauses.push("contact_ok = true");
  return { sql: clauses.length ? `where ${clauses.join(" and ")}` : "", params };
}

export async function listFeedback(db: Db, filters: FeedbackFilters): Promise<Feedback[]> {
  const { sql, params } = where(filters);
  const page = Math.max(1, filters.page ?? 1);
  params.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const rows = await db.query<Row>(
    `select ${COLS} from feedback ${sql} order by created_at desc limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return rows.map(toFeedback);
}

export async function countFeedback(db: Db, filters: FeedbackFilters): Promise<number> {
  const { sql, params } = where(filters);
  const rows = await db.query<{ n: number }>(
    `select count(*)::int as n from feedback ${sql}`,
    params,
  );
  return rows[0]?.n ?? 0;
}

export async function statusCounts(db: Db): Promise<Record<FeedbackStatus, number>> {
  const rows = await db.query<{ status: FeedbackStatus; n: number }>(
    "select status, count(*)::int as n from feedback group by status",
  );
  const out = Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, 0])) as Record<
    FeedbackStatus,
    number
  >;
  for (const r of rows) out[r.status] = r.n;
  return out;
}

export async function updateFeedback(
  db: Db,
  id: string,
  input: { status?: FeedbackStatus; adminNote?: string },
): Promise<Feedback> {
  const current = await db.query<Row>(`select ${COLS} from feedback where id = $1`, [id]);
  if (!current[0]) throw new NotFound("Not found");
  const status = input.status ?? current[0].status;
  if (!FEEDBACK_STATUSES.includes(status))
    throw new z.ZodError([{ code: "custom", path: ["status"], message: "Pick a status" }]);
  const note =
    input.adminNote === undefined ? current[0].admin_note : cleanFeedbackText(input.adminNote);
  if (note.length > 2000)
    throw new z.ZodError([
      { code: "custom", path: ["adminNote"], message: "Keep the note to 2,000 characters" },
    ]);
  const rows = await db.query<Row>(
    `update feedback set status = $2, admin_note = $3, updated_at = now() where id = $1 returning ${COLS}`,
    [id, status, note],
  );
  return toFeedback(rows[0]!);
}

export async function deleteFeedback(db: Db, id: string) {
  const rows = await db.query<{ id: string }>("delete from feedback where id = $1 returning id", [
    id,
  ]);
  if (!rows[0]) throw new NotFound("Not found");
}

export async function feedbackForExport(db: Db, filters: FeedbackFilters): Promise<Feedback[]> {
  const { sql, params } = where(filters);
  const rows = await db.query<Row>(
    `select ${COLS} from feedback ${sql} order by created_at desc`,
    params,
  );
  return rows.map(toFeedback);
}

export function feedbackCsv(rows: Feedback[]): string {
  const out = [
    csvRow([
      "id",
      "created_at",
      "stand_name",
      "source",
      "kind",
      "tier_pref",
      "message",
      "page_path",
      "contact_ok",
      "contact",
      "status",
      "admin_note",
      "updated_at",
    ]),
  ];
  for (const r of rows) {
    out.push(
      csvRow([
        r.id,
        r.createdAt.toISOString(),
        r.standName ?? "",
        r.source,
        r.kind,
        r.tierPref,
        r.message,
        r.pagePath ?? "",
        r.contactOk,
        r.contact ?? "",
        r.status,
        r.adminNote,
        r.updatedAt.toISOString(),
      ]),
    );
  }
  return out.join("\r\n") + "\r\n";
}

export function parseFeedbackFilters(params: URLSearchParams): FeedbackFilters {
  const status = params
    .getAll("status")
    .flatMap((s) => s.split(","))
    .filter((s): s is FeedbackStatus => (FEEDBACK_STATUSES as readonly string[]).includes(s));
  const kind = params.get("kind");
  const tierPref = params.get("tier");
  const stand = params.get("stand")?.trim() || undefined;
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  const q = params.get("q")?.trim() || undefined;
  const page = Number(params.get("page") ?? "1");
  return {
    status: status.length ? status : undefined,
    kind: (FEEDBACK_KINDS as readonly string[]).includes(kind ?? "")
      ? (kind as FeedbackKind)
      : undefined,
    tierPref: (FEEDBACK_TIERS as readonly string[]).includes(tierPref ?? "")
      ? (tierPref as FeedbackTier)
      : undefined,
    stand,
    from: from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : undefined,
    to: to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : undefined,
    q,
    contactOk: params.get("contact") === "1" ? true : undefined,
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
  };
}

export { FEEDBACK_SOURCES };
