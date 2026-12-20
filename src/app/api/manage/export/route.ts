import { z } from "zod";
import { getDb } from "@/db";
import { ownerOr401, route, todayIn } from "@/lib/server";
import { invoicesBetween } from "@/services/invoices";
import { salesCsv } from "@/services/sales";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const GET = route(async (req) => {
  const stand = await ownerOr401();
  const url = new URL(req.url);
  const to = day.catch(todayIn(stand.timeZone)).parse(url.searchParams.get("to"));
  const from = day.catch(to).parse(url.searchParams.get("from"));
  const csv = salesCsv(await invoicesBetween(await getDb(), stand, from, to), stand.timeZone);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="honor-stand-${stand.slug}-${from}-to-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
