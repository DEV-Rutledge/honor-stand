import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { updateSign } from "@/services/stands";

export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  return updateSign(await getDb(), stand.id, await json(req));
});
