import { getDb } from "@/db";
import { imageResponse } from "@/lib/upload";
import { getLogo } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const logo = await getLogo(await getDb(), (await ctx.params).slug);
  if (!logo) return new Response("Not found", { status: 404 });
  const versioned = new URL(req.url).searchParams.has("v");
  return imageResponse(
    logo.bytes,
    logo.type,
    versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
  );
}
