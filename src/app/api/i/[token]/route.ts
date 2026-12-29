import { z } from "zod";
import { getDb } from "@/db";
import { HttpError, json, route } from "@/lib/server";
import { asJsonObject } from "@/lib/json";
import { BUYER_METHODS, paymentsSchema } from "@/lib/payments";
import { expireOpenCheckouts } from "@/services/checkout";
import { buyerCancel, buyerPaid, invoiceByToken } from "@/services/invoices";

type Ctx = { params: Promise<{ token: string }> };
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid"), method: z.enum(BUYER_METHODS) }),
  z.object({ action: z.literal("cancel") }),
]);

export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const token = (await ctx.params).token;
  const found = await invoiceByToken(db, token);
  if (!found) throw new HttpError(404, "Invoice not found");
  const b = body.parse(await json(req));
  if (b.action === "cancel") {
    await expireOpenCheckouts(db, found.invoice.id);
    await buyerCancel(db, token);
  } else {
    const rows = await db.query<{ payments: unknown }>(
      "select payments from stands where id = $1",
      [found.standId],
    );
    await buyerPaid(db, token, b.method, paymentsSchema.parse(asJsonObject(rows[0]?.payments ?? {})));
    await expireOpenCheckouts(db, found.invoice.id);
  }
  return { ok: true };
});
