import { z } from "zod";
import { getDb } from "@/db";
import { imageResponse } from "@/lib/upload";
import { getPublicProductPhoto } from "@/services/product-photos";

type Ctx = { params: Promise<{ productId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const id = z.uuid().safeParse((await ctx.params).productId);
  if (!id.success) return new Response("Not found", { status: 404 });
  const photo = await getPublicProductPhoto(await getDb(), id.data);
  if (!photo) return new Response("Not found", { status: 404 });
  const versioned = new URL(req.url).searchParams.has("v");
  return imageResponse(
    photo.bytes,
    photo.type,
    versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
  );
}
