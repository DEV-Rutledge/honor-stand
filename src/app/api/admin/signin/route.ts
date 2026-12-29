import { z } from "zod";
import { getDb } from "@/db";
import { adminConfigured, adminKeyMatches, setAdminCookie } from "@/lib/admin";
import { clientId, HttpError, json, route } from "@/lib/server";
import { hashKey } from "@/lib/keys";
import { allow } from "@/services/rate-limit";
import { RateLimited } from "@/services/stands";

const body = z.object({ key: z.string().max(200) });
const FAIL = "That key didn't work.";

export const POST = route(async (req) => {
  if (!adminConfigured()) throw new HttpError(404, "Not found");
  const { key } = body.parse(await json(req, 8_000));
  const db = await getDb();
  const net = hashKey(await clientId());
  if (!adminKeyMatches(key)) {
    const netOk = await allow(db, `admin-signin:${net}`, 5, 900);
    const globalOk = await allow(db, "admin-signin-global", 50, 3600);
    if (!netOk || !globalOk) throw new RateLimited(FAIL);
    throw new HttpError(401, FAIL);
  }
  await setAdminCookie();
  return { ok: true };
});
