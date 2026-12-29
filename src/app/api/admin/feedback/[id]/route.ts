import { z } from "zod";
import { getDb } from "@/db";
import { adminOr401 } from "@/lib/admin-server";
import { FEEDBACK_STATUSES } from "@/lib/feedback";
import { json, route } from "@/lib/server";
import { deleteFeedback, updateFeedback } from "@/services/feedback";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({
  status: z.enum(FEEDBACK_STATUSES).optional(),
  adminNote: z.string().max(2000).optional(),
  delete: z.boolean().optional(),
});

export const POST = route<Ctx>(async (req, ctx) => {
  await adminOr401();
  const id = z.uuid().parse((await ctx.params).id);
  const b = body.parse(await json(req, 8_000));
  const db = await getDb();
  if (b.delete) {
    await deleteFeedback(db, id);
    return { ok: true };
  }
  return updateFeedback(db, id, { status: b.status, adminNote: b.adminNote });
});
