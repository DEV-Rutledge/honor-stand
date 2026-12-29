import { getDb } from "@/db";
import { MAX_PHOTO_BYTES, MAX_PHOTO_EDGE } from "@/lib/image";
import { ownerOr401, route } from "@/lib/server";
import { readImageUpload } from "@/lib/upload";
import { setSignPhoto } from "@/services/stands";

/** Body is the raw image after the browser resized and re-encoded it. */
export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  const { bytes, type } = await readImageUpload(req, {
    standId: stand.id,
    bucket: "photo-upload",
    maxBytes: MAX_PHOTO_BYTES,
    maxEdge: MAX_PHOTO_EDGE,
    label: "Sign photos",
  });
  await setSignPhoto(await getDb(), stand.id, bytes, type);
  return { ok: true };
});

export const DELETE = route(async () => {
  const stand = await ownerOr401();
  await setSignPhoto(await getDb(), stand.id, null, null);
  return { ok: true };
});
