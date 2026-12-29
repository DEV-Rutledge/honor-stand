import { z } from "zod";
import { asJsonObject } from "./json";

/** Branding tab is on main after PR #6. */
export const BRANDING_STEP_ENABLED = true;

export const SETUP_STEPS = ["items", "branding", "pay", "print"] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];

export const setupRecordSchema = z.object({
  startedAt: z.string().optional(),
  skipped: z.array(z.enum(SETUP_STEPS)).default([]),
  printedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  dismissedAt: z.string().optional(),
  cashOnlyAt: z.string().optional(),
});
export type SetupRecord = z.infer<typeof setupRecordSchema>;

export const EMPTY_SETUP: SetupRecord = { skipped: [] };

export function parseSetup(raw: unknown): SetupRecord {
  const parsed = setupRecordSchema.safeParse(asJsonObject(raw ?? {}));
  return parsed.success ? parsed.data : EMPTY_SETUP;
}

export type SetupFacts = {
  productCount: number;
  chargesEnabled: boolean;
  hasPaymentHandle: boolean;
  brandingSaved: boolean;
};

export type DerivedStep = {
  id: SetupStepId | "ready";
  title: string;
  done: boolean;
  skipped: boolean;
  skippable: boolean;
};

export type SetupProgress = {
  record: SetupRecord;
  steps: DerivedStep[];
  current: SetupStepId | "ready";
  doneCount: number;
  total: number;
  finished: boolean;
  showChecklist: boolean;
};

const STEP_TITLE: Record<SetupStepId, string> = {
  items: "Add what you sell",
  branding: "Make it yours (optional)",
  pay: "Choose how buyers pay you",
  print: "Print your QR sign",
};

export function visibleSetupSteps(): SetupStepId[] {
  return SETUP_STEPS.filter((id) => id !== "branding" || BRANDING_STEP_ENABLED);
}

function stepDone(id: SetupStepId, record: SetupRecord, facts: SetupFacts): boolean {
  if (id === "items") return facts.productCount > 0;
  if (id === "branding") return facts.brandingSaved;
  if (id === "pay")
    return facts.chargesEnabled || facts.hasPaymentHandle || !!record.cashOnlyAt;
  if (id === "print") return !!record.printedAt;
  return false;
}

/** Completing a step on its normal tab counts, even if setup was never opened. */
export function deriveSetupProgress(
  raw: unknown,
  facts: SetupFacts,
  opts: { unfinishedHint?: boolean } = {},
): SetupProgress {
  const record = parseSetup(raw);
  const ids = visibleSetupSteps();
  const steps: DerivedStep[] = ids.map((id) => {
    const skipped = record.skipped.includes(id);
    const done = stepDone(id, record, facts);
    return {
      id,
      title: STEP_TITLE[id],
      done,
      skipped: skipped && !done,
      skippable: true,
    };
  });
  const remaining = steps.find((s) => !s.done && !s.skipped);
  const allSettled = !remaining;
  const finished = !!record.finishedAt || allSettled;
  const current: SetupStepId | "ready" = finished ? "ready" : remaining!.id;
  const doneCount = steps.filter((s) => s.done || s.skipped).length;
  const total = steps.length;
  const looksUnfinished =
    opts.unfinishedHint ??
    (facts.productCount === 0 || (!facts.chargesEnabled && !facts.hasPaymentHandle));
  const showChecklist = !finished && !record.dismissedAt && looksUnfinished;
  return { record, steps, current, doneCount, total, finished, showChecklist };
}

export function hasPaymentHandle(p: {
  venmo: string;
  cashapp: string;
  paypal: string;
  square: string;
}): boolean {
  return !!(p.venmo || p.cashapp || p.paypal || p.square);
}
