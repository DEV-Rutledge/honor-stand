import { getDb } from "@/db";
import { route } from "@/lib/server";
import { ownerPreordersOr404 } from "@/lib/preorder-owner";
import { listOrders, preordersCsv } from "@/services/preorders";

export const GET = route(async (req) => {
  const stand = await ownerPreordersOr404();
  const url = new URL(req.url);
  const windowId = url.searchParams.get("window") ?? undefined;
  const csv = preordersCsv(await listOrders(await getDb(), stand.id, { windowId }), stand.timeZone);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="honor-stand-preorders-${stand.slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
