import { z } from "zod";
import { asJsonObject } from "./json";
import { formatCents } from "./money";

type Stocked = { stock: number | null; soldOut: boolean };

const soldOut = (p: Stocked) => p.soldOut || (p.stock !== null && p.stock <= 0);

/** Tracked stock of 1–3 is "Low". */
export const LOW_AT = 3;
export const LIVE_POLL_MS = 20_000;
export const LIVE_IDLE_MS = 15 * 60_000;
export const LIVE_CACHE = "public, s-maxage=15, stale-while-revalidate=30";
export const LIVE_IMAGE_CACHE = "public, s-maxage=60, stale-while-revalidate=300";

export const liveSettingsSchema = z.object({
  showCounts: z.boolean().default(true),
  closed: z.boolean().default(false),
});
export type LiveSettings = z.infer<typeof liveSettingsSchema>;

export const DEFAULT_LIVE: LiveSettings = { showCounts: true, closed: false };

export function parseLiveSettings(raw: unknown): LiveSettings {
  const parsed = liveSettingsSchema.safeParse(asJsonObject(raw ?? {}));
  return parsed.success ? parsed.data : DEFAULT_LIVE;
}

export type Availability = "in_stock" | "low" | "sold_out";

export function availabilityOf(p: Stocked): Availability {
  if (soldOut(p)) return "sold_out";
  if (p.stock !== null && p.stock <= LOW_AT) return "low";
  return "in_stock";
}

/** Words for the live page and share card. Never shows a negative count. */
export function availabilityLabel(p: Stocked, showCounts: boolean): string {
  const state = availabilityOf(p);
  if (state === "sold_out") return "Sold out";
  if (p.stock === null) return "In stock";
  if (!showCounts) return state === "low" ? "Low" : "In stock";
  if (state === "low") return `${p.stock} left · Low`;
  return `${p.stock} left`;
}

export type LiveItem = {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  hasPhoto: boolean;
  photoVersion: string | null;
  availability: Availability;
  label: string;
  count?: number;
  category?: string | null;
  categoryLabel?: string | null;
};

export type LivePublic = {
  version: number;
  changedAt: string;
  closed: boolean;
  showCounts: boolean;
  items: LiveItem[];
};

export function publicCount(p: Stocked, showCounts: boolean): number | undefined {
  if (!showCounts || p.stock === null || soldOut(p)) return undefined;
  return Math.max(0, p.stock);
}

export function sortLiveItems<T extends { availability: Availability }>(items: T[]): T[] {
  return [
    ...items.filter((i) => i.availability !== "sold_out"),
    ...items.filter((i) => i.availability === "sold_out"),
  ];
}

export function inStockItems<T extends { availability: Availability }>(items: T[]): T[] {
  return items.filter((i) => i.availability !== "sold_out");
}

export function updatedAgo(changedAt: string | Date, now = new Date()): string {
  const then = new Date(changedAt).getTime();
  const sec = Math.max(0, Math.round((now.getTime() - then) / 1000));
  if (sec < 45) return "Updated just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `Updated ${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `Updated ${hr} hr ago`;
  const day = Math.round(hr / 24);
  return `Updated ${day} day${day === 1 ? "" : "s"} ago`;
}

export function livePath(slug: string, version?: number): string {
  return version === undefined ? `/s/${slug}/today` : `/s/${slug}/today?v=${version}`;
}

export function ogImagePath(slug: string, version: number): string {
  return `/s/${slug}/today/opengraph-image?v=${version}`;
}

export function ogTitle(standName: string): string {
  return `At the stand today: ${standName}`;
}

export function ogDescription(opts: {
  closed: boolean;
  items: { name: string; priceCents: number; availability: Availability }[];
  changedAt: string;
  now?: Date;
}): string {
  if (opts.closed) return "The stand is closed right now.";
  const open = inStockItems(opts.items);
  if (opts.items.length === 0) return "Nothing listed right now.";
  if (open.length === 0) return "Sold out for today.";
  const line = open
    .slice(0, 3)
    .map((i) => `${i.name} ${formatCents(i.priceCents)}`)
    .join(" · ");
  return `${line}. ${updatedAgo(opts.changedAt, opts.now)}.`;
}

export function ogAlt(standName: string, closed: boolean): string {
  return closed
    ? `${standName} is closed right now.`
    : `At the stand today at ${standName}: items, prices, and what's left.`;
}

export function smsShareText(opts: {
  standName: string;
  closed: boolean;
  items: { name: string; availability: Availability }[];
  url: string;
}): string {
  if (opts.closed) return `${opts.standName} is closed right now. See the stand: ${opts.url}`;
  const names = inStockItems(opts.items)
    .slice(0, 3)
    .map((i) => i.name);
  if (names.length === 0)
    return `${opts.standName}: sold out for today. See the stand: ${opts.url}`;
  return `${opts.standName} today: ${names.join(", ")}. See what's left: ${opts.url}`;
}

export function shareTitle(standName: string): string {
  return `At the stand today: ${standName}`;
}
