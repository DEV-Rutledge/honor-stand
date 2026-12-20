import { z } from "zod";
import { getDb } from "@/db";
import { HttpError, json, route, setOwnerCookie } from "@/lib/server";
import { authenticate } from "@/services/stands";

const body = z.object({ credential: z.string().trim().max(200) });

export const POST = route(async (req) => {
  const { credential } = body.parse(await json(req));
  const stand = await authenticate(await getDb(), credential);
  if (!stand)
    throw new HttpError(401, "That owner key doesn't match a stand. Check it and try again.");
  const dot = credential.indexOf(".");
  await setOwnerCookie(stand.id, credential.slice(dot + 1));
  return { ok: true };
});
