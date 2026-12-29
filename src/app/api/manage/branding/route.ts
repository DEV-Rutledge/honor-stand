import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { resetBranding, saveBranding } from "@/services/stands";

export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  return saveBranding(await getDb(), stand, await json(req));
});

export const POST = route(async (req) => {
  const stand = await ownerOr401();
  const body = (await json(req)) as { action?: string };
  if (body.action !== "reset") return saveBranding(await getDb(), stand, body);
  return resetBranding(await getDb(), stand);
});
