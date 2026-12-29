import { getDb } from "@/db";
import { json, route } from "@/lib/server";
import { ownerPreordersOr404 } from "@/lib/preorder-owner";
import { saveWindow } from "@/services/preorders";

export const POST = route(async (req) => {
  const stand = await ownerPreordersOr404();
  return saveWindow(await getDb(), stand.id, await json(req));
});
