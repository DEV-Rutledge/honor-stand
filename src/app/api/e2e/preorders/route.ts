import { getDb } from "@/db";
import { HttpError, ownerOr401, route } from "@/lib/server";
import { setPreordersEnabled } from "@/services/stands";

/** Test-only unlock. Production never sets E2E. */
export const POST = route(async () => {
  if (process.env.E2E !== "1") throw new HttpError(404, "Not found");
  const stand = await ownerOr401();
  await setPreordersEnabled(await getDb(), stand.id, true);
  return { ok: true };
});
