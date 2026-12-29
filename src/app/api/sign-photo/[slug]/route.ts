import { getDb } from "@/db";
import { imageResponse } from "@/lib/upload";
import { getSignPhoto } from "@/services/stands";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const photo = await getSignPhoto(await getDb(), (await ctx.params).slug);
  if (!photo) return new Response("Not found", { status: 404 });
  const versioned = new URL(req.url).searchParams.has("v");
  return imageResponse(
    photo.bytes,
    photo.type,
    versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
  );
}
