import { describe, expect, it } from "vitest";
import {
  assertUpload,
  ImageRejected,
  MAX_IMAGE_PIXELS,
  MAX_LOGO_BYTES,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_EDGE,
  readImage,
} from "@/lib/image";
import { sniffImage } from "@/lib/sign";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** Minimal JPEG: SOI, SOF0 with the given size, SOS, EOI. Enough for header checks. */
function jpeg(width: number, height: number, complete = true): Uint8Array {
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xd8;
  sof[2] = 0xff;
  sof[3] = 0xc0;
  sof[4] = 0x00;
  sof[5] = 0x11;
  sof[6] = 0x08;
  sof[7] = (height >> 8) & 0xff;
  sof[8] = height & 0xff;
  sof[9] = (width >> 8) & 0xff;
  sof[10] = width & 0xff;
  sof[11] = 0x03;
  const out = complete ? Buffer.concat([sof, Buffer.from([0xff, 0xd9])]) : sof;
  return new Uint8Array(out);
}

function pngWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(PNG_1PX);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe("image sniffing", () => {
  it("identifies logos by their bytes and rejects SVG", () => {
    expect(sniffImage(PNG_1PX)).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<!doctype html><html>"))).toBeNull();
  });
});

describe("image validation limits", () => {
  it("accepts a small PNG logo", () => {
    const info = assertUpload(PNG_1PX, { maxBytes: MAX_LOGO_BYTES, label: "Logos" });
    expect(info).toMatchObject({ type: "image/png", width: 1, height: 1 });
  });

  it("rejects SVG and HTML for logos and photos", () => {
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    expect(() => assertUpload(svg, { maxBytes: MAX_LOGO_BYTES, label: "Logos" })).toThrow(
      ImageRejected,
    );
    expect(() =>
      assertUpload(svg, { maxBytes: MAX_PHOTO_BYTES, maxEdge: MAX_PHOTO_EDGE, label: "Sign photos" }),
    ).toThrow(/PNG, JPG or WebP/);
  });

  it("rejects files over the byte cap", () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set(PNG_1PX);
    expect(() =>
      assertUpload(big, { maxBytes: MAX_PHOTO_BYTES, maxEdge: MAX_PHOTO_EDGE, label: "Sign photos" }),
    ).toThrow(/500 KB/);
  });

  it("rejects images over 6000 px on a side", () => {
    expect(() =>
      assertUpload(pngWithSize(6001, 1), { maxBytes: MAX_LOGO_BYTES, label: "Logos" }),
    ).toThrow(/6000 pixels/);
  });

  it("rejects images over 25 megapixels", () => {
    const side = Math.ceil(Math.sqrt(MAX_IMAGE_PIXELS)) + 1;
    expect(() =>
      assertUpload(jpeg(side, side), { maxBytes: MAX_LOGO_BYTES, label: "Logos" }),
    ).toThrow(/25 megapixels/);
  });

  it("rejects photos larger than 1600 px on the long side", () => {
    expect(() =>
      assertUpload(jpeg(1601, 800), {
        maxBytes: MAX_PHOTO_BYTES,
        maxEdge: MAX_PHOTO_EDGE,
        label: "Sign photos",
      }),
    ).toThrow(/1600 pixels/);
  });

  it("rejects truncated files", () => {
    expect(() =>
      assertUpload(jpeg(10, 10, false), { maxBytes: MAX_LOGO_BYTES, label: "Logos" }),
    ).toThrow(/damaged/);
    const cut = PNG_1PX.subarray(0, 20);
    expect(readImage(cut)).toBeNull();
  });
});
