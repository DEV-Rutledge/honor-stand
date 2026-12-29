import type { Db } from "@/db";
import { confirmPaidSession, markCheckoutExpired } from "./checkout";
import {
  applyPreorderRefund,
  confirmPreorderSession,
  markPreorderCheckoutExpired,
  preorderCheckoutBySession,
} from "./preorder-checkout";
import { applyAccountUpdated, markDeauthorized } from "./stand-stripe";
import type { StripeEventLike } from "@/lib/stripe";

const HANDLED = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "account.updated",
  "account.application.deauthorized",
  "charge.refunded",
]);

function sessionFields(obj: Record<string, unknown>) {
  const pi = obj.payment_intent;
  return {
    id: String(obj.id ?? ""),
    paymentStatus: typeof obj.payment_status === "string" ? obj.payment_status : null,
    amountTotal: typeof obj.amount_total === "number" ? obj.amount_total : null,
    currency: typeof obj.currency === "string" ? obj.currency : null,
    paymentIntentId: typeof pi === "string" ? pi : null,
  };
}

/** Idempotent Connect webhook handler. Live-mode events are ignored in this build. */
export async function handleStripeEvent(db: Db, event: StripeEventLike): Promise<void> {
  const inserted = await db.query<{ event_id: string }>(
    "insert into stripe_events (event_id, type) values ($1, $2) on conflict do nothing returning event_id",
    [event.id, event.type],
  );
  if (!inserted[0]) return;
  if (event.livemode) return;
  if (!HANDLED.has(event.type)) return;

  const obj = event.data.object;
  if (event.type === "account.updated") {
    const id = typeof obj.id === "string" ? obj.id : event.account;
    if (!id) return;
    await applyAccountUpdated(db, id, !!obj.charges_enabled, !!obj.details_submitted);
    return;
  }
  if (event.type === "account.application.deauthorized") {
    const id = event.account ?? (typeof obj.id === "string" ? obj.id : null);
    if (id) await markDeauthorized(db, id);
    return;
  }
  if (event.type === "checkout.session.expired") {
    if (typeof obj.id === "string") {
      const preorder = await markPreorderCheckoutExpired(db, obj.id, event.account);
      if (!preorder) await markCheckoutExpired(db, obj.id, event.account);
    }
    return;
  }
  if (event.type === "charge.refunded") {
    const pi = obj.payment_intent;
    const refunded = typeof obj.amount_refunded === "number" ? obj.amount_refunded : 0;
    await applyPreorderRefund(
      db,
      typeof pi === "string" ? pi : null,
      refunded,
      event.account,
    );
    return;
  }
  if (typeof obj.id === "string" && (await preorderCheckoutBySession(db, obj.id))) {
    await confirmPreorderSession(db, sessionFields(obj), event.account);
    return;
  }
  await confirmPaidSession(db, sessionFields(obj), event.account);
}
