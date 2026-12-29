import { getDb } from "@/db";
import { HttpError } from "@/lib/server";
import { assertUpload, ImageRejected } from "@/lib/image";
import { allow } from "@/services/rate-limit";
import { RateLimited } from "@/services/stands";

export async function readImageUpload(
  req: Request,
  opts: { standId: string; bucket: string; maxBytes: number; maxEdge?: number; label: string },
) {
  const db = await getDb();
  if (!(await allow(db, `${opts.bucket}:${opts.standId}`, 20, 3600))) {
    throw new RateLimited("Too many image uploads. Try again in an hour.");
  }
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > opts.maxBytes) {
    const kb = Math.round(opts.maxBytes / 1024);
    throw new HttpError(413, `${opts.label} can be up to ${kb} KB`);
  }
  const bytes = new Uint8Array(await req.arrayBuffer());
  try {
    const info = assertUpload(bytes, {
      maxBytes: opts.maxBytes,
      maxEdge: opts.maxEdge,
      label: opts.label,
    });
    return { bytes, type: info.type };
  } catch (e) {
    if (e instanceof ImageRejected) throw new HttpError(e.status, e.message);
    throw e;
  }
}

export function imageResponse(
  bytes: Uint8Array,
  type: string,
  cache: string,
): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": type,
      "Cache-Control": cache,
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
