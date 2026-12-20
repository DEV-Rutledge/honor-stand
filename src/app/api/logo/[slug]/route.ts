import { getDb } from "@/db";
import { getLogo } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const logo = await getLogo(await getDb(), (await ctx.params).slug);
  if (!logo) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(logo.bytes), {
    headers: {
      "Content-Type": logo.type,
      "Cache-Control": "public, max-age=300",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
