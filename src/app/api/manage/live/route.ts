import { getDb } from "@/db";
import { json, ownerOr401, route } from "@/lib/server";
import { saveLiveSettings } from "@/services/live";

export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  return saveLiveSettings(await getDb(), stand.id, await json(req));
});
