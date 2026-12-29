import { getDb } from "@/db";
import { adminOr401 } from "@/lib/admin-server";
import { route } from "@/lib/server";
import { feedbackCsv, feedbackForExport, parseFeedbackFilters } from "@/services/feedback";

export const GET = route(async (req) => {
  await adminOr401();
  const filters = parseFeedbackFilters(new URL(req.url).searchParams);
  const csv = feedbackCsv(await feedbackForExport(await getDb(), filters));
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="honor-stand-feedback-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
