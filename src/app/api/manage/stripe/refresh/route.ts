import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { currentStand, requestOrigin } from "@/lib/server";
import { StripeConnectNotEnabled, StripeKeyError, StripeNotConfigured } from "@/lib/stripe";
import { startOnboarding } from "@/services/stand-stripe";

/** Stripe Account Links land here when a link expires. Owner cookie required; then a fresh link. */
export async function GET() {
  const stand = await currentStand();
  if (!stand) return NextResponse.redirect(new URL("/manage/signin", await requestOrigin()));
  try {
    const { url } = await startOnboarding(await getDb(), stand.id, await requestOrigin());
    return NextResponse.redirect(url);
  } catch (e) {
    const q =
      e instanceof StripeKeyError
        ? "permission"
        : e instanceof StripeConnectNotEnabled
          ? "setup"
          : e instanceof StripeNotConfigured
            ? "config"
            : "error";
    return NextResponse.redirect(new URL(`/manage/payments?stripe=${q}`, await requestOrigin()));
  }
}
