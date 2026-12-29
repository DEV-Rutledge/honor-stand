import { getDb } from "@/db";
import { DEMO_CARD_REFUSED } from "@/lib/demo";
import { preordersLiveForStand } from "@/lib/preorder-flag";
import { buyerCookie, clientId, HttpError, json, requestOrigin, route, setBuyerCookie } from "@/lib/server";
import { STRIPE_KEY_BUYER_MESSAGE, StripeKeyError } from "@/lib/stripe";
import { reserveAndCheckout } from "@/services/preorder-checkout";
import { SoldOut, WindowFull } from "@/services/preorders";
import { allow } from "@/services/rate-limit";
import { RateLimited, standBySlug } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };

export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const stand = await standBySlug(db, (await ctx.params).slug);
  if (!stand) throw new HttpError(404, "This stand doesn't exist anymore");
  if (stand.isDemo) throw new HttpError(403, DEMO_CARD_REFUSED);
  if (!preordersLiveForStand(stand)) throw new HttpError(404, "Preorders aren't open on this stand");
  if (!(await allow(db, `preorder-client:${await clientId()}`, 10, 60))) {
    throw new RateLimited("Too many tries. Wait a minute and try again.");
  }
  try {
    const started = await reserveAndCheckout(db, stand, await json(req), await requestOrigin(), {
      saveCard: false,
      buyerKey: await buyerCookie(),
    });
    if (started.buyerKey) await setBuyerCookie(started.buyerKey);
    return { url: started.url, token: started.token };
  } catch (e) {
    if (e instanceof RateLimited) throw e;
    if (e instanceof SoldOut || e instanceof WindowFull) throw new HttpError(409, e.message);
    if (e instanceof StripeKeyError) throw new HttpError(409, STRIPE_KEY_BUYER_MESSAGE);
    const msg = e instanceof Error ? e.message : "";
    const safe =
      msg === "Card payment isn't available for this total" ||
      msg === "Stripe didn't return a checkout page" ||
      msg.startsWith("You can order") ||
      msg.startsWith("Enter");
    throw new HttpError(400, safe ? msg : "Card payment isn't available right now. Ask the farmer.");
  }
});
