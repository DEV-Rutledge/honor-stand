import { z } from "zod";
import { getDb } from "@/db";
import { HttpError, json, route } from "@/lib/server";
import { confirmPreorderFromReturn, startPreorderCheckout } from "@/services/preorder-checkout";
import { orderByToken, requestCancel, retryHold } from "@/services/preorders";
import { standById } from "@/services/stands";
import { requestOrigin } from "@/lib/server";
import { STRIPE_KEY_BUYER_MESSAGE, StripeKeyError } from "@/lib/stripe";
import { DEMO_CARD_REFUSED } from "@/lib/demo";

type Ctx = { params: Promise<{ token: string }> };

export const POST = route<Ctx>(async (req, ctx) => {
  const db = await getDb();
  const token = (await ctx.params).token;
  const found = await orderByToken(db, token);
  if (!found) throw new HttpError(404, "Order not found");
  const stand = await standById(db, found.standId);
  if (!stand) throw new HttpError(404, "This stand doesn't exist anymore");
  if (stand.isDemo) throw new HttpError(403, DEMO_CARD_REFUSED);
  const body = z
    .discriminatedUnion("action", [
      z.object({ action: z.literal("cancel"), reason: z.string().max(200).default("") }),
      z.object({ action: z.literal("retry") }),
      z.object({ action: z.literal("pay_balance") }),
      z.object({ action: z.literal("confirm"), sessionId: z.string().optional() }),
    ])
    .parse(await json(req));
  if (body.action === "cancel") {
    await requestCancel(db, token, body.reason);
    return { ok: true };
  }
  if (body.action === "confirm") {
    await confirmPreorderFromReturn(db, token, body.sessionId ?? null);
    return { ok: true };
  }
  if (body.action === "retry") {
    const order = await retryHold(db, stand, token);
    try {
      return await startPreorderCheckout(db, stand, order, await requestOrigin(), {
        saveCard: false,
        buyerKey: null,
        paymentKind: order.deposit ? "deposit" : "full",
      });
    } catch (e) {
      if (e instanceof StripeKeyError) throw new HttpError(409, STRIPE_KEY_BUYER_MESSAGE);
      throw e;
    }
  }
  try {
    return await startPreorderCheckout(db, stand, found.order, await requestOrigin(), {
      saveCard: false,
      buyerKey: null,
      paymentKind: "balance",
    });
  } catch (e) {
    if (e instanceof StripeKeyError) throw new HttpError(409, STRIPE_KEY_BUYER_MESSAGE);
    throw new HttpError(400, e instanceof Error ? e.message : "Card payment isn't available");
  }
});
