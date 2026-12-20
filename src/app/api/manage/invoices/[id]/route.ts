import { z } from "zod";
import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { METHODS } from "@/lib/payments";
import { ownerSetStatus } from "@/services/invoices";

type Ctx = { params: Promise<{ id: string }> };
const body = z.object({
  status: z.enum(["received", "not_received", "buyer_paid"]),
  method: z.enum(METHODS).optional(),
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const stand = await ownerOr401();
  const id = z.uuid().parse((await ctx.params).id);
  const b = body.parse(await json(req));
  await ownerSetStatus(await getDb(), stand.id, id, b.status, b.method);
  return { ok: true };
});
