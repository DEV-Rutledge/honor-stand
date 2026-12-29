import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { saveStockCounts } from "@/services/stock-counts";

export const POST = route(async (req) => {
  const stand = await ownerOr401();
  return saveStockCounts(await getDb(), stand.id, await json(req));
});
