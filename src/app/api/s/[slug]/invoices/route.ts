import { getDb } from "@/db";
import { HttpError, json, route } from "@/lib/server";
import { createInvoice } from "@/services/invoices";
import { standBySlug } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };

/** Buyer checkout. Prices come from the database, never from the request. */
export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const stand = await standBySlug(db, (await ctx.params).slug);
  if (!stand) throw new HttpError(404, "This stand doesn't exist anymore");
  const inv = await createInvoice(db, stand, await json(req));
  return { token: inv.token, number: inv.number };
});
