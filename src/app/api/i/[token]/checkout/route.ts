import { z } from "zod";
import { getDb } from "@/db";
import { buyerCookie, HttpError, json, requestOrigin, route, setBuyerCookie } from "@/lib/server";
import { DEMO_CARD_REFUSED } from "@/lib/demo";
import { STRIPE_KEY_BUYER_MESSAGE, StripeKeyError } from "@/lib/stripe";
import { startCheckout } from "@/services/checkout";
import { invoiceByToken } from "@/services/invoices";
import { RateLimited, standBySlug } from "@/services/stands";

type Ctx = { params: Promise<{ token: string }> };

/** Start or resume card checkout for an invoice the buyer already created. */
export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const found = await invoiceByToken(db, (await ctx.params).token);
  if (!found) throw new HttpError(404, "Invoice not found");
  const standRows = await db.query<{ slug: string }>("select slug from stands where id = $1", [
    found.standId,
  ]);
  const stand = standRows[0] ? await standBySlug(db, standRows[0].slug) : null;
  if (!stand) throw new HttpError(404, "This stand doesn't exist anymore");
  if (stand.isDemo) throw new HttpError(403, DEMO_CARD_REFUSED);
  const b = z.object({ saveCard: z.boolean().optional() }).parse(await json(req));
  try {
    const result = await startCheckout(db, stand, found.invoice, await requestOrigin(), {
      saveCard: !!b.saveCard,
      buyerKey: await buyerCookie(),
    });
    if (result.buyerKey) await setBuyerCookie(result.buyerKey);
    return { url: result.url };
  } catch (e) {
    if (e instanceof RateLimited) throw e;
    if (e instanceof StripeKeyError) throw new HttpError(409, STRIPE_KEY_BUYER_MESSAGE);
    const msg = e instanceof Error ? e.message : "";
    const safe =
      msg === "Card payment isn't available for this total" ||
      msg === "This invoice can't be paid by card anymore" ||
      msg === "Stripe didn't return a checkout page";
    throw new HttpError(400, safe ? msg : "Card payment isn't available");
  }
});
