import { z } from "zod";
import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { moveProduct, setHidden, updateProduct } from "@/services/products";

type Ctx = { params: Promise<{ id: string }> };
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), product: z.unknown() }),
  z.object({ action: z.enum(["hide", "show", "up", "down"]) }),
]);

export const PATCH = route<Ctx>(async (req, ctx) => {
  const stand = await ownerOr401();
  const id = z.uuid().parse((await ctx.params).id);
  const a = action.parse(await json(req));
  const db = await getDb();
  switch (a.action) {
    case "update":
      return updateProduct(db, stand.id, id, a.product as never);
    case "hide":
    case "show":
      return setHidden(db, stand.id, id, a.action === "hide");
    case "up":
    case "down":
      return moveProduct(db, stand.id, id, a.action === "up" ? -1 : 1);
  }
});
