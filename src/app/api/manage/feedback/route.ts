import { getDb } from "@/db";
import { clientId, json, ownerOr401, route } from "@/lib/server";
import { submitOwnerFeedback } from "@/services/feedback";

export const POST = route(async (req) => {
  const stand = await ownerOr401();
  const body = await json(req, 8_000);
  await submitOwnerFeedback(await getDb(), stand, body, await clientId());
  return { ok: true };
});
