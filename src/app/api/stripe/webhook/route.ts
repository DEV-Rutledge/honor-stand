import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { constructWebhookEvent, webhookSecret } from "@/lib/stripe";
import { handleStripeEvent } from "@/services/webhook";

const MAX_BODY = 256_000;

/** Stripe Connect webhook. No same-origin check: Stripe is not this site. Signature is required. */
export async function POST(req: Request) {
  const secret = webhookSecret();
  if (!secret) {
    return NextResponse.json(
      {
        error:
          "STRIPE_WEBHOOK_SECRET is not set. Card checkout still works; this endpoint will accept events after the secret is added.",
      },
      { status: 503 },
    );
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let event;
  try {
    event = constructWebhookEvent(raw, req.headers.get("stripe-signature"), secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  try {
    await handleStripeEvent(await getDb(), event);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
