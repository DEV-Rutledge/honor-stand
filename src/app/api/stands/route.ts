import { z } from "zod";
import { getDb } from "@/db";
import { clientId, json, route, setOwnerCookie } from "@/lib/server";
import { createStand } from "@/services/stands";

const body = z.object({
  name: z.string(),
  timeZone: z.string().max(64).default("America/Chicago"),
});

/** Start a stand. The owner key is returned once, here, so the owner can save it. */
export const POST = route(async (req) => {
  const { name, timeZone } = body.parse(await json(req));
  const { stand, ownerKey } = await createStand(await getDb(), {
    name,
    timeZone,
    clientId: await clientId(),
  });
  await setOwnerCookie(stand.id, ownerKey);
  return { standId: stand.id, slug: stand.slug, ownerKey };
});
