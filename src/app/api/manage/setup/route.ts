import { z } from "zod";
import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { SETUP_STEPS } from "@/lib/setup";
import {
  dismissSetupChecklist,
  finishSetup,
  markCashOnly,
  markPrinted,
  markSetupStarted,
  setupProgress,
  skipSetupStep,
} from "@/services/setup";
import { standBySlug } from "@/services/stands";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("skip"), step: z.enum(SETUP_STEPS) }),
  z.object({ action: z.literal("printed") }),
  z.object({ action: z.literal("cashOnly") }),
  z.object({ action: z.literal("finish") }),
  z.object({ action: z.literal("dismiss") }),
]);

export const GET = route(async () => {
  const stand = await ownerOr401();
  return setupProgress(await getDb(), stand);
});

export const POST = route(async (req) => {
  const stand = await ownerOr401();
  const db = await getDb();
  const b = body.parse(await json(req));
  if (b.action === "start") await markSetupStarted(db, stand);
  if (b.action === "skip") await skipSetupStep(db, stand, b.step);
  if (b.action === "printed") await markPrinted(db, stand);
  if (b.action === "cashOnly") await markCashOnly(db, stand);
  if (b.action === "finish") await finishSetup(db, stand);
  if (b.action === "dismiss") await dismissSetupChecklist(db, stand);
  const fresh = (await standBySlug(db, stand.slug))!;
  return setupProgress(db, fresh);
});
