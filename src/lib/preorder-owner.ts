import { HttpError, ownerOr401 } from "@/lib/server";
import { preordersGloballyEnabled } from "@/lib/preorder-flag";
import type { Stand } from "@/services/stands";

export async function ownerPreordersOr404(): Promise<Stand> {
  if (!preordersGloballyEnabled()) throw new HttpError(404, "Not found");
  const stand = await ownerOr401();
  if (!stand.preordersEnabled) {
    throw new HttpError(403, "Preorders aren't turned on for this stand yet");
  }
  return stand;
}
