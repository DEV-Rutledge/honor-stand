import { sniffImage } from "./sign";

export const MAX_LOGO_BYTES = 300 * 1024;
export const MAX_PHOTO_BYTES = 500 * 1024;
export const MAX_PHOTO_EDGE = 1600;
export const MAX_ITEM_PHOTO_BYTES = 150 * 1024;
export const MAX_ITEM_PHOTO_EDGE = 800;
export const MAX_IMAGE_SIDE = 6000;
export const MAX_IMAGE_PIXELS = 25_000_000;

export type ImageType = "image/png" | "image/jpeg" | "image/webp";

export type ImageInfo = {
  type: ImageType;
  width: number;
  height: number;
};

export class ImageRejected extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function u16(b: Uint8Array, i: number): number {
  return (b[i]! << 8) | b[i + 1]!;
}
function u32(b: Uint8Array, i: number): number {
  return ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
}
function u24le(b: Uint8Array, i: number): number {
  return b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
}

function pngInfo(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 24) return null;
  if (String.fromCharCode(...b.slice(12, 16)) !== "IHDR") return null;
  const width = u32(b, 16);
  const height = u32(b, 20);
  if (width < 1 || height < 1) return null;
  return { width, height };
}

function pngComplete(b: Uint8Array): boolean {
  // IEND is the last 12 bytes of a well-formed PNG.
  if (b.length < 20) return false;
  const tail = b.slice(b.length - 8);
  return String.fromCharCode(...tail.slice(0, 4)) === "IEND";
}

function jpegInfo(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    while (i < b.length && b[i] === 0xff) i++;
    if (i >= b.length) return null;
    const marker = b[i]!;
    i++;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 1 >= b.length) return null;
    const len = u16(b, i);
    if (len < 2 || i + len > b.length) return null;
    const sof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (sof) {
      if (len < 7) return null;
      const height = u16(b, i + 3);
      const width = u16(b, i + 5);
      if (width < 1 || height < 1) return null;
      return { width, height };
    }
    i += len;
  }
  return null;
}

function jpegComplete(b: Uint8Array): boolean {
  return b.length >= 4 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
}

function webpInfo(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 30) return null;
  const chunk = String.fromCharCode(...b.slice(12, 16));
  if (chunk === "VP8X" && b.length >= 30) {
    const width = u24le(b, 24) + 1;
    const height = u24le(b, 27) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunk === "VP8 " && b.length >= 30) {
    // Lossy bitstream: start code 9d 01 2a then 14-bit width/height.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    const width = (b[26]! | (b[27]! << 8)) & 0x3fff;
    const height = (b[28]! | (b[29]! << 8)) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunk === "VP8L" && b.length >= 25) {
    if (b[20] !== 0x2f) return null;
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

function webpComplete(b: Uint8Array): boolean {
  if (b.length < 12) return false;
  const riffSize = b[4]! | (b[5]! << 8) | (b[6]! << 16) | (b[7]! << 24);
  return riffSize + 8 === b.length;
}

/** Read type and pixel size from the file bytes. Never trusts a name or Content-Type. */
export function readImage(bytes: Uint8Array): ImageInfo | null {
  const type = sniffImage(bytes);
  if (!type) return null;
  const size =
    type === "image/png" ? pngInfo(bytes) : type === "image/jpeg" ? jpegInfo(bytes) : webpInfo(bytes);
  if (!size) return null;
  return { type, ...size };
}

export function imageComplete(bytes: Uint8Array, type: ImageType): boolean {
  if (type === "image/png") return pngComplete(bytes);
  if (type === "image/jpeg") return jpegComplete(bytes);
  return webpComplete(bytes);
}

/**
 * Shared upload checks for logos and sign photos.
 * `maxEdge` is extra for photos (browser already resized to 1600).
 */
export function assertUpload(
  bytes: Uint8Array,
  opts: { maxBytes: number; maxEdge?: number; label: string },
): ImageInfo {
  if (bytes.length === 0) throw new ImageRejected(400, "Choose an image");
  if (bytes.length > opts.maxBytes) {
    const kb = Math.round(opts.maxBytes / 1024);
    throw new ImageRejected(413, `${opts.label} can be up to ${kb} KB`);
  }
  const type = sniffImage(bytes);
  if (!type) throw new ImageRejected(415, "Use a PNG, JPG or WebP image");
  const info = readImage(bytes);
  if (!info) throw new ImageRejected(415, "That image looks damaged. Try another file.");
  if (!imageComplete(bytes, type))
    throw new ImageRejected(415, "That image looks damaged. Try another file.");
  if (info.width > MAX_IMAGE_SIDE || info.height > MAX_IMAGE_SIDE) {
    throw new ImageRejected(413, "Images can be up to 6000 pixels on a side");
  }
  if (info.width * info.height > MAX_IMAGE_PIXELS) {
    throw new ImageRejected(413, "Images can be up to 25 megapixels");
  }
  if (opts.maxEdge && (info.width > opts.maxEdge || info.height > opts.maxEdge)) {
    throw new ImageRejected(413, `${opts.label} can be up to ${opts.maxEdge} pixels on the long side`);
  }
  return info;
}
