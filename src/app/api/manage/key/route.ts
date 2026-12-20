import { getDb } from "@/db";
import { ownerOr401, route, setOwnerCookie } from "@/lib/server";
import { rotateOwnerKey } from "@/services/stands";

/** New owner key; other devices are signed out. Returned once so the owner can save a new card. */
export const POST = route(async () => {
  const stand = await ownerOr401();
  const key = await rotateOwnerKey(await getDb(), stand.id);
  await setOwnerCookie(stand.id, key);
  return { standId: stand.id, ownerKey: key };
});
