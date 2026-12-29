export const FEEDBACK_KINDS = ["idea", "problem", "praise"] as const;
export const FEEDBACK_TIERS = ["free", "pro", "unsure"] as const;
export const FEEDBACK_STATUSES = [
  "new",
  "reviewing",
  "planned_free",
  "planned_pro",
  "declined",
  "shipped",
] as const;
export const FEEDBACK_SOURCES = ["owner", "buyer"] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type FeedbackTier = (typeof FEEDBACK_TIERS)[number];
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export type FeedbackSource = (typeof FEEDBACK_SOURCES)[number];

export const OWNER_FEEDBACK_PATHS = [
  "/manage",
  "/manage/products",
  "/manage/payments",
  "/manage/print",
  "/manage/branding",
  "/manage/settings",
  "/manage/setup",
] as const;

export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  new: "New",
  reviewing: "Reviewing",
  planned_free: "Planned (free)",
  planned_pro: "Planned (pro)",
  declined: "Declined",
  shipped: "Shipped",
};

export const KIND_LABEL: Record<FeedbackKind, string> = {
  idea: "Idea",
  problem: "Problem",
  praise: "Praise",
};

export const TIER_LABEL: Record<FeedbackTier, string> = {
  free: "Free",
  pro: "Pro",
  unsure: "Not sure",
};

export const MASCOT_HIDDEN_KEY = "hs_mascot_hidden";
export const MASCOT_EVENT = "hs-mascot";

/** Owner path only. Query strings and unknown paths are dropped. */
export function allowOwnerPath(path: string | undefined | null): string | null {
  if (!path) return null;
  const clean = path.split("?")[0]!.split("#")[0]!;
  return (OWNER_FEEDBACK_PATHS as readonly string[]).includes(clean) ? clean : null;
}

/** Trim, normalize line endings, drop control characters except newline and tab, collapse extra blank lines. */
export function cleanFeedbackText(raw: string): string {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  let out = "";
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (ch === "\n" || ch === "\t" || (code >= 32 && code !== 127)) out += ch;
  }
  return out.replace(/\n{4,}/g, "\n\n\n").trim();
}
