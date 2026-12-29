import { z } from "zod";
import { getDb } from "@/db";
import { HttpError, json, route } from "@/lib/server";
import { ownerPreordersOr404 } from "@/lib/preorder-owner";
import { refundPreorder } from "@/services/preorder-checkout";
import {
  cancelOrder,
  createHold,
  declineCancel,
  markBalanceOther,
  markNoShow,
  markPickedUp,
  markRefunded,
  moveOrderWindow,
  orderByPickupCode,
  returnToStock,
  sendBalance,
  setFinalPrice,
} from "@/services/preorders";
import { setPreorderCancelNote as saveNote } from "@/services/stands";

const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("pickup"),
    orderId: z.uuid().optional(),
    code: z.string().optional(),
  }),
  z.object({ action: z.literal("no_show"), orderId: z.uuid() }),
  z.object({ action: z.literal("move"), orderId: z.uuid(), windowId: z.uuid() }),
  z.object({ action: z.literal("return_stock"), orderId: z.uuid() }),
  z.object({ action: z.literal("cancel"), orderId: z.uuid() }),
  z.object({ action: z.literal("decline_cancel"), orderId: z.uuid(), note: z.string().max(200).default("") }),
  z.object({ action: z.literal("mark_refunded"), orderId: z.uuid() }),
  z.object({
    action: z.literal("refund"),
    orderId: z.uuid(),
    amountCents: z.number().int().positive(),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("final_price"),
    orderId: z.uuid(),
    weightLb: z.number().positive().max(2000).optional(),
    finalPriceCents: z.number().int().min(0).optional(),
  }),
  z.object({ action: z.literal("send_balance"), orderId: z.uuid() }),
  z.object({ action: z.literal("balance_other"), orderId: z.uuid() }),
  z.object({ action: z.literal("cancel_note"), note: z.string().max(280) }),
  z.object({
    action: z.literal("hand"),
    itemId: z.uuid(),
    qty: z.number().int().min(1).max(100),
    windowId: z.uuid(),
    buyerName: z.string().trim().min(1).max(80),
    buyerEmail: z.string().trim().email().max(120),
    buyerPhone: z.string().max(40).optional(),
    buyerNote: z.string().max(200).optional(),
    paidCents: z.number().int().min(0),
  }),
]);

export const POST = route(async (req) => {
  const stand = await ownerPreordersOr404();
  const db = await getDb();
  const body = action.parse(await json(req));
  if (body.action === "cancel_note") {
    await saveNote(db, stand.id, body.note);
    return { ok: true };
  }
  if (body.action === "hand") {
    return createHold(db, stand, body, {
      source: "farmer",
      paidCents: body.paidCents,
      confirmedBy: "owner",
    });
  }
  if (body.action === "pickup") {
    let id = body.orderId;
    if (!id && body.code) {
      const found = await orderByPickupCode(db, stand.id, body.code);
      if (!found) throw new HttpError(404, "That pickup code isn't on this stand");
      id = found.id;
    }
    if (!id) throw new HttpError(400, "Enter a pickup code");
    try {
      return await markPickedUp(db, stand.id, id);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Can't mark picked up");
    }
  }
  if (body.action === "no_show") {
    await markNoShow(db, stand.id, body.orderId);
    return { ok: true };
  }
  if (body.action === "move") {
    await moveOrderWindow(db, stand.id, body.orderId, body.windowId);
    return { ok: true };
  }
  if (body.action === "return_stock") {
    await returnToStock(db, stand.id, body.orderId);
    return { ok: true };
  }
  if (body.action === "cancel") {
    await cancelOrder(db, stand.id, body.orderId);
    return { ok: true };
  }
  if (body.action === "decline_cancel") {
    await declineCancel(db, stand.id, body.orderId, body.note);
    return { ok: true };
  }
  if (body.action === "mark_refunded") {
    await markRefunded(db, stand.id, body.orderId);
    return { ok: true };
  }
  if (body.action === "refund") {
    await refundPreorder(db, stand, body.orderId, body.amountCents);
    return { ok: true };
  }
  if (body.action === "final_price") {
    return setFinalPrice(db, stand.id, body.orderId, body);
  }
  if (body.action === "send_balance") {
    await sendBalance(db, stand.id, body.orderId);
    return { ok: true };
  }
  if (body.action === "balance_other") {
    await markBalanceOther(db, stand.id, body.orderId);
    return { ok: true };
  }
  throw new HttpError(400, "Unknown action");
});
