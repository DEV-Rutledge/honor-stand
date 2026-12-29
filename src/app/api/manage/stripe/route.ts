import { z } from "zod";
import { getDb } from "@/db";
import { json, ownerOr401, requestOrigin, route } from "@/lib/server";
import {
  disconnectStripe,
  refreshAccountStatus,
  setCardOffered,
  startOnboarding,
  stripeStatus,
} from "@/services/stand-stripe";

export const GET = route(async () => {
  const stand = await ownerOr401();
  return stripeStatus(await getDb(), stand.id);
});

const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("connect"),
    returnTo: z.enum(["payments", "setup"]).optional(),
  }),
  z.object({ action: z.literal("refresh") }),
  z.object({ action: z.literal("disconnect") }),
  z.object({ action: z.literal("card"), offered: z.boolean() }),
]);

export const POST = route(async (req) => {
  const stand = await ownerOr401();
  const db = await getDb();
  const b = body.parse(await json(req));
  if (b.action === "connect")
    return startOnboarding(
      db,
      stand.id,
      await requestOrigin(),
      b.returnTo === "setup" ? "/manage/setup?stripe=return" : "/manage/payments?stripe=return",
    );
  if (b.action === "refresh") return refreshAccountStatus(db, stand.id);
  if (b.action === "disconnect") {
    await disconnectStripe(db, stand.id);
    return stripeStatus(db, stand.id);
  }
  await setCardOffered(db, stand.id, b.offered);
  return stripeStatus(db, stand.id);
});
