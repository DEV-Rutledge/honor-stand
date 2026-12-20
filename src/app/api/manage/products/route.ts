import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { addProduct } from "@/services/products";

export const POST = route(async (req) => {
  const stand = await ownerOr401();
  return addProduct(await getDb(), stand.id, (await json(req)) as never);
});
