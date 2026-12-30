/**
 * Buyer-page stall sections. Brand's crate art, accents, and labels live here
 * so the look can be retuned without hunting through buyer components.
 *
 * Uncategorized products (null / empty) display under Other. No keyword inference.
 * Drop-in Brand file: `src/lib/sections.config.json`.
 */

import brandConfig from "./sections.config.json";

export const SECTION_SKIP_MAX = 6;

export const FIXED_SECTION_IDS = [
  "meats",
  "dairy",
  "eggs",
  "produce",
  "baked",
  "plants",
  "other",
] as const;
export type FixedSectionId = (typeof FIXED_SECTION_IDS)[number];

export const PRODUCT_CATEGORY_IDS = [...FIXED_SECTION_IDS, "custom"] as const;
export type ProductCategoryId = (typeof PRODUCT_CATEGORY_IDS)[number];

export type SectionIconSet = {
  webp: { 96: string; 192: string; 512: string };
  png: { 96: string; 192: string };
};

export type StandSectionConfig = {
  id: FixedSectionId;
  label: string;
  accent: string;
  tint: string;
  alt: string;
  icons: SectionIconSet;
};

const EMPTY_ICONS: SectionIconSet = {
  webp: {
    96: "/sections/crate-empty_96.webp",
    192: "/sections/crate-empty_192.webp",
    512: "/sections/crate-empty_512.webp",
  },
  png: {
    96: "/sections/crate-empty_96.png",
    192: "/sections/crate-empty_192.png",
  },
};

function brandIcons(key: string): SectionIconSet {
  const hit = brandConfig.sections.find((s) => s.key === key);
  if (!hit) return EMPTY_ICONS;
  return {
    webp: {
      96: `/sections/${hit.icons.webp["96"]}`,
      192: `/sections/${hit.icons.webp["192"]}`,
      512: `/sections/${hit.icons.webp["512"]}`,
    },
    png: {
      96: `/sections/${hit.icons.png["96"]}`,
      192: `/sections/${hit.icons.png["192"]}`,
    },
  };
}

function fromBrand(key: FixedSectionId, fallbackLabel: string): StandSectionConfig {
  const hit = brandConfig.sections.find((s) => s.key === key);
  return {
    id: key,
    label: hit?.label ?? fallbackLabel,
    accent: hit?.accent ?? "#84501A",
    tint: hit?.tint ?? "#F0EAE4",
    alt: hit?.alt ?? "",
    icons: hit ? brandIcons(key) : EMPTY_ICONS,
  };
}

/**
 * Plants & flowers has no Brand crate yet. Empty crate + placeholder accent
 * so swapping in a later icon is a one-line change in this file.
 */
export const PLANTS_PLACEHOLDER_ACCENT = "#5E7A3A";
export const PLANTS_PLACEHOLDER_TINT = "#EAEDE6";

/** Fixed list order. Custom labels sort after these, then Other. */
export const STAND_SECTIONS: readonly StandSectionConfig[] = [
  fromBrand("meats", "Meats"),
  fromBrand("dairy", "Dairy"),
  fromBrand("eggs", "Eggs"),
  fromBrand("produce", "Produce"),
  fromBrand("baked", "Baked goods"),
  {
    id: "plants",
    label: "Plants & flowers",
    accent: PLANTS_PLACEHOLDER_ACCENT,
    tint: PLANTS_PLACEHOLDER_TINT,
    alt: "Empty wooden crate",
    icons: EMPTY_ICONS,
  },
  fromBrand("other", "Other"),
];

export const TILE_FRAME = {
  border: brandConfig.tile.border,
  labelColor: brandConfig.tile.labelColor,
  radiusMobilePx: 18,
  radiusDesktopPx: 22,
  accentBarPx: 7,
} as const;

export const EMPTY_CRATE = {
  icons: EMPTY_ICONS,
  alt: brandConfig.emptyCrate.alt,
} as const;

const FIXED = new Map(STAND_SECTIONS.map((s) => [s.id, s]));

export type Categorizable = {
  category?: string | null;
  categoryLabel?: string | null;
  soldOut?: boolean;
};

export type ResolvedSection = {
  key: string;
  label: string;
  kind: "fixed" | "custom" | "other";
  accent: string;
  tint: string;
  alt: string;
  icons: SectionIconSet;
};

export function isFixedSectionId(value: string): value is FixedSectionId {
  return (FIXED_SECTION_IDS as readonly string[]).includes(value);
}

export function isProductCategoryId(value: string): value is ProductCategoryId {
  return (PRODUCT_CATEGORY_IDS as readonly string[]).includes(value);
}

export function customSectionKey(label: string): string {
  return `custom:${label.trim()}`;
}

function asResolved(s: StandSectionConfig, kind: ResolvedSection["kind"] = "fixed"): ResolvedSection {
  return {
    key: s.id,
    label: s.label,
    kind,
    accent: s.accent,
    tint: s.tint,
    alt: s.alt,
    icons: s.icons,
  };
}

/** Map a stored product category onto the stall it belongs in. */
export function resolveSection(item: Categorizable): ResolvedSection {
  const raw = item.category?.trim() ?? "";
  const custom = item.categoryLabel?.trim() ?? "";
  if (raw === "custom" && custom) {
    const other = FIXED.get("other")!;
    return {
      key: customSectionKey(custom),
      label: custom,
      kind: "custom",
      accent: other.accent,
      tint: other.tint,
      alt: EMPTY_CRATE.alt,
      icons: EMPTY_ICONS,
    };
  }
  if (raw && isFixedSectionId(raw) && raw !== "other") {
    return asResolved(FIXED.get(raw)!);
  }
  return asResolved(FIXED.get("other")!, "other");
}

export function sectionFromKey(key: string): ResolvedSection | null {
  if (key.startsWith("custom:")) {
    const label = key.slice("custom:".length).trim();
    if (!label) return null;
    return resolveSection({ category: "custom", categoryLabel: label });
  }
  if (isFixedSectionId(key)) return resolveSection({ category: key });
  return null;
}

export function uniqueSectionKeys(items: Categorizable[]): string[] {
  return [...new Set(items.map((i) => resolveSection(i).key))];
}

/** Tiny or single-section stands skip the stall step. Counts every listed item. */
export function shouldSkipSections(items: Categorizable[]): boolean {
  if (items.length <= SECTION_SKIP_MAX) return true;
  return uniqueSectionKeys(items).length <= 1;
}

export type GroupedSection<T extends Categorizable> = ResolvedSection & {
  items: T[];
  soldOut: boolean;
  count: number;
};

function sectionRank(section: ResolvedSection): [number, number, string] {
  if (section.kind === "fixed") {
    const i = FIXED_SECTION_IDS.indexOf(section.key as FixedSectionId);
    return [0, i === -1 ? 99 : i, section.label];
  }
  if (section.kind === "custom") return [1, 0, section.label.toLowerCase()];
  return [2, 0, section.label];
}

/**
 * Hide empty sections. Fully sold-out sections sort last. Otherwise fixed
 * list order, then custom labels, then Other. No owner reordering in v1.
 */
export function groupStandSections<T extends Categorizable>(items: T[]): GroupedSection<T>[] {
  const buckets = new Map<string, GroupedSection<T>>();
  for (const item of items) {
    const section = resolveSection(item);
    const existing = buckets.get(section.key);
    if (existing) existing.items.push(item);
    else buckets.set(section.key, { ...section, items: [item], soldOut: false, count: 0 });
  }
  const grouped = [...buckets.values()].map((g) => ({
    ...g,
    count: g.items.length,
    soldOut: g.items.length > 0 && g.items.every((i) => i.soldOut === true),
  }));
  grouped.sort((a, b) => {
    if (a.soldOut !== b.soldOut) return a.soldOut ? 1 : -1;
    const ra = sectionRank(a);
    const rb = sectionRank(b);
    if (ra[0] !== rb[0]) return ra[0] - rb[0];
    if (ra[1] !== rb[1]) return ra[1] - rb[1];
    return ra[2].localeCompare(rb[2]);
  });
  return grouped;
}

export function sectionAccessibleName(section: {
  label: string;
  count: number;
  soldOut: boolean;
}): string {
  if (section.soldOut) return `${section.label}, sold out`;
  return `${section.label}, ${section.count} ${section.count === 1 ? "item" : "items"}`;
}

export function sectionHref(slug: string, key: string): string {
  return `/s/${slug}?section=${encodeURIComponent(key)}`;
}

export function parseSectionParam(raw: string | string[] | undefined | null): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return null;
  const key = value.trim();
  return sectionFromKey(key) ? key : null;
}

/** Preorder catalog ids onto the same stall keys. Poultry sits with Meats. */
export function preorderSectionKey(category: string): string {
  if (category === "meat" || category === "poultry") return "meats";
  if (category === "baked") return "baked";
  if (isFixedSectionId(category)) return category;
  return "other";
}

export const REGULATED_STAND_SECTIONS = new Set(["meats", "dairy"]);

export function isRegulatedStandSection(key: string): boolean {
  return REGULATED_STAND_SECTIONS.has(key);
}

export function tileIcons(section: ResolvedSection, soldOut: boolean): SectionIconSet {
  return soldOut ? EMPTY_CRATE.icons : section.icons;
}
