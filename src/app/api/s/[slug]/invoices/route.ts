import { getDb } from "@/db";
import { DEMO_NO_RECORDS } from "@/lib/demo";
import { HttpError, json, route } from "@/lib/server";
import { cleanupDemoInvoices } from "@/services/demo";
import { createInvoice } from "@/services/invoices";
import { standBySlug } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };

/** Buyer checkout. Prices come from the database, never from the request. */
export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const stand = await standBySlug(db, (await ctx.params).slug);
  if (!stand) throw new HttpError(404, "This stand doesn't exist anymore");
  if (stand.isDemo) {
    await cleanupDemoInvoices(db, stand.id);
    throw new HttpError(403, DEMO_NO_RECORDS);
  }
  const inv = await createInvoice(db, stand, await json(req));
  return { token: inv.token, number: inv.number };
});
