import { z } from "zod";
import { getDb } from "@/db";
import { json, route } from "@/lib/server";
import { ownerPreordersOr404 } from "@/lib/preorder-owner";
import { cancelWindow, saveWindow } from "@/services/preorders";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const stand = await ownerPreordersOr404();
  const id = (await ctx.params).id;
  const body = await json(req);
  const cancel = z.object({ action: z.literal("cancel") }).safeParse(body);
  if (cancel.success) {
    await cancelWindow(await getDb(), stand.id, id);
    return { ok: true };
  }
  return saveWindow(await getDb(), stand.id, body, id);
});
