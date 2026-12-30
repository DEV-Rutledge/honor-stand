import { z } from "zod";

export const SIGN_SIZES = [
  { id: "letter", name: "Letter · 8½ × 11 in", w: 8.5, h: 11 },
  { id: "a4", name: "A4 · 210 × 297 mm", w: 210 / 25.4, h: 297 / 25.4 },
  { id: "tabloid", name: "Tabloid · 11 × 17 in", w: 11, h: 17 },
  { id: "card-5x7", name: "Card · 5 × 7 in", w: 5, h: 7 },
  { id: "tent", name: "Table tent · half letter, folds to stand", w: 8.5, h: 11 },
] as const;
export type SignSizeId = (typeof SIGN_SIZES)[number]["id"];

/** Ready-made color pairs. Each passes 7:1 (checked in tests). Farm-stand presets replace Prism purple and Charcoal. */
export const SIGN_THEMES = [
  { id: "classic", name: "Classic black and white", bg: "#ffffff", fg: "#111111" },
  { id: "stand-green", name: "Stand green", bg: "#2f5d3a", fg: "#ffffff" },
  { id: "hollow-navy", name: "Hollow navy", bg: "#1f3f5b", fg: "#f6f0e1" },
  { id: "wood", name: "Wood", bg: "#684828", fg: "#f6f0e1" },
  { id: "barn", name: "Barn red", bg: "#7a1f1f", fg: "#ffffff" },
  { id: "forest", name: "Forest green", bg: "#1f4d2b", fg: "#ffffff" },
  { id: "sky", name: "Sky", bg: "#e8f3ff", fg: "#0b3a66" },
  { id: "sunflower", name: "Sunflower", bg: "#ffe08a", fg: "#232326" },
  { id: "kraft", name: "Kraft paper", bg: "#ead9b8", fg: "#3b2a1a" },
] as const;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Signs are read from a car or across a table: custom colors must reach 4.5:1. */
export const MIN_SIGN_CONTRAST = 4.5;

const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #1f4d2b")
  .transform((s) => s.toLowerCase());

export const signSchema = z
  .object({
    title: z.string().trim().min(1, "Give the sign a title").max(40),
    tagline: z.string().trim().max(80).default(""),
    footer: z.string().trim().max(80).default(""),
    bg: hex.default("#ffffff"),
    fg: hex.default("#111111"),
    showPayments: z.boolean().default(true),
    size: z.enum(SIGN_SIZES.map((s) => s.id) as [SignSizeId, ...SignSizeId[]]).default("letter"),
    taglineOverride: z.string().trim().max(80).default(""),
    useOwnColors: z.boolean().default(false),
    showPhoto: z.boolean().default(true),
    kitTarget: z.enum(["buyer", "today"]).default("buyer"),
    kitSteps: z.boolean().default(true),
    kitMascot: z.boolean().default(false),
    kitPaper: z.enum(["letter", "a4"]).default("letter"),
  })
  .refine((s) => contrast(s.bg, s.fg) >= MIN_SIGN_CONTRAST, {
    message:
      "Those two colors are too close to read from a distance. Pick colors with more contrast.",
    path: ["fg"],
  });
export type Sign = z.infer<typeof signSchema>;

export const defaultSign = (standName: string): Sign => ({
  title: standName.slice(0, 40),
  tagline: "",
  footer: "Thank you for supporting our stand",
  bg: "#ffffff",
  fg: "#111111",
  showPayments: true,
  size: "letter",
  taglineOverride: "",
  useOwnColors: false,
  showPhoto: true,
  kitTarget: "buyer",
  kitSteps: true,
  kitMascot: false,
  kitPaper: "letter",
});

export const MAX_LOGO_BYTES = 300 * 1024;

/** Identify an image by its first bytes, never by its file name. */
export function sniffImage(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  const b = bytes;
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 12 &&
    String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}
