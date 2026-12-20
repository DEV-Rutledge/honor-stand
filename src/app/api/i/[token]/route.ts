import { z } from "zod";
import { getDb } from "@/db";
import { HttpError, json, route } from "@/lib/server";
import { METHODS, paymentsSchema } from "@/lib/payments";
import { buyerCancel, buyerPaid, invoiceByToken } from "@/services/invoices";

type Ctx = { params: Promise<{ token: string }> };
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid"), method: z.enum(METHODS) }),
  z.object({ action: z.literal("cancel") }),
]);

export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const token = (await ctx.params).token;
  const found = await invoiceByToken(db, token);
  if (!found) throw new HttpError(404, "Invoice not found");
  const b = body.parse(await json(req));
  if (b.action === "cancel") await buyerCancel(db, token);
  else {
    const rows = await db.query<{ payments: unknown }>(
      "select payments from stands where id = $1",
      [found.standId],
    );
    await buyerPaid(db, token, b.method, paymentsSchema.parse(rows[0]?.payments ?? {}));
  }
  return { ok: true };
});
