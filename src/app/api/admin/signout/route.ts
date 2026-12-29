import { adminConfigured, clearAdminCookie } from "@/lib/admin";
import { HttpError, route } from "@/lib/server";

export const POST = route(async () => {
  if (!adminConfigured()) throw new HttpError(404, "Not found");
  await clearAdminCookie();
  return { ok: true };
});
