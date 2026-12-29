import { getDb } from "@/db";
import { MAX_LOGO_BYTES } from "@/lib/image";
import { ownerOr401, route } from "@/lib/server";
import { readImageUpload } from "@/lib/upload";
import { setLogo } from "@/services/stands";

/** Body is the raw image. Its type is read from its bytes, never from the file name or header. */
export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  const { bytes, type } = await readImageUpload(req, {
    standId: stand.id,
    bucket: "logo-upload",
    maxBytes: MAX_LOGO_BYTES,
    label: "Logos",
  });
  await setLogo(await getDb(), stand.id, bytes, type);
  return { ok: true };
});

export const DELETE = route(async () => {
  const stand = await ownerOr401();
  await setLogo(await getDb(), stand.id, null, null);
  return { ok: true };
});
