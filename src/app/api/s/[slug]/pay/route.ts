import { z } from "zod";
import { getDb } from "@/db";
import { buyerCookie, HttpError, json, requestOrigin, route, setBuyerCookie } from "@/lib/server";
import { DEMO_CARD_REFUSED } from "@/lib/demo";
import { payCart } from "@/services/checkout";
import { standBySlug } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };
const body = z.object({
  lines: z.array(z.object({ productId: z.uuid(), qty: z.number().int() })),
  saveCard: z.boolean().optional(),
});

/** One-step card checkout: create the invoice, then send the buyer to Stripe Checkout. */
export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const stand = await standBySlug(db, (await ctx.params).slug);
  if (!stand) throw new HttpError(404, "This stand doesn't exist anymore");
  if (stand.isDemo) throw new HttpError(403, DEMO_CARD_REFUSED);
  const b = body.parse(await json(req));
  const result = await payCart(db, stand, { lines: b.lines }, await requestOrigin(), {
    saveCard: !!b.saveCard,
    buyerKey: await buyerCookie(),
  });
  if (result.buyerKey) await setBuyerCookie(result.buyerKey);
  return { token: result.token, url: result.url };
});
