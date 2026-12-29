import { z } from "zod";
import { getDb } from "@/db";
import { MAX_ITEM_PHOTO_BYTES, MAX_ITEM_PHOTO_EDGE } from "@/lib/image";
import { ownerOr401, route } from "@/lib/server";
import { readImageUpload } from "@/lib/upload";
import { setProductPhoto } from "@/services/product-photos";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = route<Ctx>(async (req, ctx) => {
  const stand = await ownerOr401();
  const id = z.uuid().parse((await ctx.params).id);
  const { bytes, type } = await readImageUpload(req, {
    standId: stand.id,
    bucket: "item-photo-upload",
    maxBytes: MAX_ITEM_PHOTO_BYTES,
    maxEdge: MAX_ITEM_PHOTO_EDGE,
    label: "Item photos",
  });
  await setProductPhoto(await getDb(), stand.id, id, bytes, type);
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const stand = await ownerOr401();
  const id = z.uuid().parse((await ctx.params).id);
  await setProductPhoto(await getDb(), stand.id, id, null, null);
  return { ok: true };
});
