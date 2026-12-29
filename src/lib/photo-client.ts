import { MAX_ITEM_PHOTO_BYTES, MAX_ITEM_PHOTO_EDGE, MAX_PHOTO_BYTES, MAX_PHOTO_EDGE } from "./image";

/** Resize and re-encode in the browser so phone photos shrink and EXIF/GPS is dropped. */
export async function prepareSignPhoto(file: File): Promise<Blob> {
  return preparePhoto(file, MAX_PHOTO_EDGE, MAX_PHOTO_BYTES);
}

/** Item photos stay smaller than sign photos: 800 px and 150 KB. */
export async function prepareItemPhoto(file: File): Promise<Blob> {
  return preparePhoto(file, MAX_ITEM_PHOTO_EDGE, MAX_ITEM_PHOTO_BYTES);
}

async function preparePhoto(file: File, maxEdge: number, maxBytes: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long > maxEdge ? maxEdge / long : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  for (const type of ["image/webp", "image/jpeg"] as const) {
    for (const q of [0.86, 0.74, 0.62, 0.5, 0.4]) {
      const blob = await encode(type, q);
      if (blob && blob.size > 0 && blob.size <= maxBytes) return blob;
    }
  }
  throw new Error("That photo is still too big after resizing. Try a smaller picture.");
}
