import { getDb } from "@/db";
import { json, route } from "@/lib/server";
import { ownerPreordersOr404 } from "@/lib/preorder-owner";
import { saveItem } from "@/services/preorders";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const stand = await ownerPreordersOr404();
  return saveItem(await getDb(), stand.id, await json(req), (await ctx.params).id);
});
