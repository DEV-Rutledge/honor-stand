import { z } from "zod";
import { getDb } from "@/db";
import { clearOwnerCookie, HttpError, json, ownerOr401, route } from "@/lib/server";
import { deleteStand, updateStandName } from "@/services/stands";

export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  const b = z.object({ name: z.string(), timeZone: z.string().max(64) }).parse(await json(req));
  await updateStandName(await getDb(), stand.id, b.name, b.timeZone);
  return { ok: true };
});

/** Deletes the stand and every product, invoice, logo and sign photo. Feedback is kept without the stand name or contact. The owner types the stand name to confirm. */
export const DELETE = route(async (req) => {
  const stand = await ownerOr401();
  const b = z.object({ confirm: z.string() }).parse(await json(req));
  if (b.confirm.trim() !== stand.name)
    throw new HttpError(400, "Type the stand name exactly to confirm");
  await deleteStand(await getDb(), stand.id);
  await clearOwnerCookie();
  return { ok: true };
});
