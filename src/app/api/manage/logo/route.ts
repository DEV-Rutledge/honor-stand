import { getDb } from "@/db";
import { HttpError, ownerOr401, route } from "@/lib/server";
import { MAX_LOGO_BYTES, sniffImage } from "@/lib/sign";
import { setLogo } from "@/services/stands";

/** Body is the raw image. Its type is read from its bytes, never from the file name or header. */
export const PUT = route(async (req) => {
  const stand = await ownerOr401();
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_LOGO_BYTES) throw new HttpError(413, "Logos can be up to 300 KB");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0) throw new HttpError(400, "Choose an image");
  if (bytes.length > MAX_LOGO_BYTES) throw new HttpError(413, "Logos can be up to 300 KB");
  const type = sniffImage(bytes);
  if (!type) throw new HttpError(415, "Use a PNG, JPG or WebP image");
  await setLogo(await getDb(), stand.id, bytes, type);
  return { ok: true };
});

export const DELETE = route(async () => {
  const stand = await ownerOr401();
  await setLogo(await getDb(), stand.id, null, null);
  return { ok: true };
});
