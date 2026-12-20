import { clearOwnerCookie, route } from "@/lib/server";

export const POST = route(async () => {
  await clearOwnerCookie();
  return { ok: true };
});
