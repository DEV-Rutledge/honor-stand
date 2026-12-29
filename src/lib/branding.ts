import { z } from "zod";
import { BRAND_DEFAULTS, BUYER_DEFAULT_TAGLINE, FARM } from "./brand-defaults";
import { asJsonObject } from "./json";
import { contrast, MIN_SIGN_CONTRAST, type Sign } from "./sign";

export const HEX = /^#[0-9a-fA-F]{6}$/;

const hex = z
  .string()
  .regex(HEX, "Use a color like #1f4d2b")
  .transform((s) => s.toLowerCase());

export const BRAND_PRESETS = [
  {
    id: "stand-green",
    name: "Stand green",
    primary: FARM.fieldGreen,
    accent: FARM.tomato,
    surface: FARM.cream,
  },
  {
    id: "hollow-navy",
    name: "Hollow navy",
    primary: "#1f3f5b",
    accent: FARM.tomato,
    surface: FARM.cream,
  },
  {
    id: "barn-red",
    name: "Barn red",
    primary: "#7a1f1f",
    accent: FARM.butter,
    surface: FARM.cream,
  },
  {
    id: "ink",
    name: "Ink",
    primary: FARM.ink,
    accent: FARM.tomato,
    surface: FARM.cream,
  },
  {
    id: "wood",
    name: "Wood",
    primary: "#684828",
    accent: FARM.tomato,
    surface: FARM.cream,
  },
  {
    id: "forest",
    name: "Forest green",
    primary: "#1f4d2b",
    accent: FARM.butter,
    surface: FARM.cream,
  },
  {
    id: "classic",
    name: "Classic black and white",
    primary: "#111111",
    accent: FARM.fieldGreen,
    surface: "#ffffff",
  },
  {
    id: "sky",
    name: "Sky",
    primary: "#0b3a66",
    accent: "#0b3a66",
    surface: "#e8f3ff",
  },
  {
    id: "sunflower",
    name: "Sunflower",
    primary: "#6b4a12",
    accent: "#7a1f1f",
    surface: "#ffe08a",
  },
  {
    id: "kraft",
    name: "Kraft paper",
    primary: "#3b2a1a",
    accent: FARM.tomato,
    surface: "#ead9b8",
  },
] as const;

export type BrandPresetId = (typeof BRAND_PRESETS)[number]["id"] | "custom";

export const brandingSchema = z.object({
  preset: z
    .enum([
      "stand-green",
      "hollow-navy",
      "barn-red",
      "ink",
      "wood",
      "forest",
      "classic",
      "sky",
      "sunflower",
      "kraft",
      "custom",
    ])
    .default("stand-green"),
  primary: hex.default(FARM.fieldGreen),
  accent: hex.default(FARM.tomato),
  surface: hex.default(FARM.cream),
  saved: z.boolean().default(false),
});
export type Branding = z.infer<typeof brandingSchema>;

export const EMPTY_BRANDING: Branding = {
  preset: "stand-green",
  primary: FARM.fieldGreen,
  accent: FARM.tomato,
  surface: FARM.cream,
  saved: false,
};

export const DEFAULT_SAVED_BRANDING: Branding = { ...EMPTY_BRANDING, saved: true };

export function parseBranding(raw: unknown): Branding {
  const p = brandingSchema.safeParse(asJsonObject(raw));
  return p.success ? p.data : { ...EMPTY_BRANDING };
}

export function brandingSaved(b: Branding): boolean {
  if (!BRAND_DEFAULTS.unsavedStandsKeepCurrentLook) return true;
  return b.saved === true;
}

/**
 * Accent stripe on the owner app. Farm-stand chrome stays Stand green / cream;
 * a saved farmer main color is used only as that accent.
 */
export function ownerAccentColor(branding: Branding, sign: Sign, hasPhoto: boolean): string {
  if (BRAND_DEFAULTS.ownerAppKeepsCurrentLook) return "#5b3fa8";
  const brand = resolveBrand({ branding, sign, hasPhoto });
  return brand.applied ? brand.primary : FARM.tomato;
}

const MIN_TEXT = 4.5;
const MIN_UI = 3;
const MIN_TOTALS = 7;

export function pickText(bg: string): string {
  const white = contrast(bg, FARM.white);
  const ink = contrast(bg, FARM.ink);
  return white >= ink ? FARM.white : FARM.ink;
}

export function headerReadable(bg: string): boolean {
  return contrast(bg, pickText(bg)) >= MIN_TEXT;
}

function darken(hexColor: string, amount: number): string {
  const n = hexColor.replace("#", "");
  const ch = [0, 2, 4].map((i) => {
    const v = Math.max(0, Math.round(parseInt(n.slice(i, i + 2), 16) * (1 - amount)));
    return v.toString(16).padStart(2, "0");
  });
  return `#${ch.join("")}`;
}

function mutedOn(surface: string, body: string): string {
  const candidates = [body, FARM.ink, "#3d4a38", "#5c5a63", FARM.white];
  for (const c of candidates) {
    if (contrast(c, surface) >= MIN_TEXT) return c;
  }
  return body;
}

export type ResolvedBrand = {
  applied: boolean;
  look: "legacy" | "brand";
  primary: string;
  accent: string;
  surface: string;
  headerBg: string;
  headerFg: string;
  onPrimary: string;
  body: string;
  muted: string;
  ring: string;
  accentAsText: boolean;
  accentStripe: string;
  buttonBg: string;
  buttonFg: string;
  warning: string | null;
  buyerTagline: string;
  signTagline: string;
  signBg: string;
  signFg: string;
  showPhoto: boolean;
};

export type ResolveInput = {
  branding: Branding;
  sign: Sign;
  hasPhoto: boolean;
};

function legacy(sign: Sign, hasPhoto: boolean): ResolvedBrand {
  return {
    applied: false,
    look: "legacy",
    primary: "#5b3fa8",
    accent: "#9b7be0",
    surface: "#f4f2f7",
    headerBg: "#232326",
    headerFg: "#f4f2f7",
    onPrimary: "#ffffff",
    body: "#232326",
    muted: "#5c5a63",
    ring: "#7b5ccf",
    accentAsText: true,
    accentStripe: "#9b7be0",
    buttonBg: "#5b3fa8",
    buttonFg: "#ffffff",
    warning: null,
    buyerTagline: BUYER_DEFAULT_TAGLINE,
    signTagline: sign.taglineOverride?.trim() || sign.tagline,
    signBg: sign.bg,
    signFg: sign.fg,
    showPhoto: Boolean(hasPhoto && sign.showPhoto !== false),
  };
}

/**
 * Turns saved branding + sign settings into colors and copy for each surface.
 * Unsaved stands keep today's look. Bad colors fall back to Stand green on cream.
 */
export function resolveBrand({ branding, sign, hasPhoto }: ResolveInput): ResolvedBrand {
  if (!brandingSaved(branding)) return legacy(sign, hasPhoto);

  let warning: string | null = null;
  let primary = branding.primary;
  const accent = branding.accent;
  let surface = branding.surface;
  let headerBg = primary;
  let accentStripe = accent;

  if (!headerReadable(primary)) {
    accentStripe = primary;
    const darker = darken(primary, 0.35);
    if (headerReadable(darker)) {
      headerBg = darker;
      warning = `That main color is too light for a header. It's used as the stripe, and the header uses a darker shade (${darker}).`;
    } else {
      headerBg = FARM.fieldGreen;
      primary = FARM.fieldGreen;
      warning =
        "That main color is too light for a header. The stand uses Stand green so the name stays readable.";
    }
  }

  const body = pickText(surface);
  if (contrast(body, surface) < MIN_TEXT) {
    surface = FARM.cream;
    warning = warning ?? "That page tint made the text hard to read, so the page uses cream.";
  }
  const bodyOnSurface = pickText(surface);
  const muted = mutedOn(surface, bodyOnSurface);

  if (contrast(pickText(headerBg), headerBg) < MIN_TEXT) {
    headerBg = FARM.fieldGreen;
    primary = FARM.fieldGreen;
    surface = FARM.cream;
    warning = "Those colors failed the contrast check, so the stand uses Stand green on cream.";
  }

  const onPrimary = pickText(primary);
  if (contrast(onPrimary, primary) < MIN_TEXT) {
    primary = FARM.fieldGreen;
    warning = "Those colors failed the contrast check, so the stand uses Stand green on cream.";
  }

  const accentAsText = contrast(accent, surface) >= MIN_TEXT;
  const ring = contrast(accent, surface) >= MIN_UI ? accent : primary;

  const inheritedBg = headerBg;
  const inheritedFg = pickText(inheritedBg);
  let signBg = inheritedBg;
  let signFg = inheritedFg;
  if (sign.useOwnColors) {
    if (contrast(sign.bg, sign.fg) >= MIN_SIGN_CONTRAST) {
      signBg = sign.bg;
      signFg = sign.fg;
    } else {
      warning =
        warning ??
        "The sign's own colors were too close to read, so the sign uses the stand brand colors.";
    }
  }

  const buyerTagline = sign.tagline.trim() ? sign.tagline : BUYER_DEFAULT_TAGLINE;
  const signTagline = sign.taglineOverride?.trim() || sign.tagline;

  return {
    applied: true,
    look: "brand",
    primary,
    accent,
    surface,
    headerBg,
    headerFg: pickText(headerBg),
    onPrimary: pickText(primary),
    body: pickText(surface),
    muted,
    ring,
    accentAsText,
    accentStripe,
    buttonBg: primary,
    buttonFg: pickText(primary),
    warning,
    buyerTagline,
    signTagline,
    signBg,
    signFg,
    showPhoto: Boolean(hasPhoto && sign.showPhoto !== false),
  };
}

export function presetById(id: string) {
  return BRAND_PRESETS.find((p) => p.id === id);
}

export function matchPreset(primary: string, accent: string, surface: string): BrandPresetId {
  const hit = BRAND_PRESETS.find(
    (p) => p.primary === primary && p.accent === accent && p.surface === surface,
  );
  return hit?.id ?? "custom";
}

/** Live contrast notes for the Branding tab, in plain words. */
export function contrastNotes(primary: string, accent: string, surface: string): string[] {
  const notes: string[] = [];
  const headerFg = pickText(primary);
  const headerRatio = contrast(primary, headerFg);
  notes.push(
    headerRatio >= MIN_TEXT
      ? `Header text is readable (${headerRatio.toFixed(1)}:1).`
      : `Header text is too faint (${headerRatio.toFixed(1)}:1, needs ${MIN_TEXT}:1).`,
  );
  const buttonFg = pickText(primary);
  const buttonRatio = contrast(primary, buttonFg);
  notes.push(
    buttonRatio >= MIN_TEXT
      ? `Button text is readable (${buttonRatio.toFixed(1)}:1).`
      : `Button text is too faint (${buttonRatio.toFixed(1)}:1).`,
  );
  const body = pickText(surface);
  const bodyRatio = contrast(body, surface);
  notes.push(
    bodyRatio >= MIN_TEXT
      ? `Page text is readable (${bodyRatio.toFixed(1)}:1).`
      : `Page text is too faint on that tint (${bodyRatio.toFixed(1)}:1).`,
  );
  const accentRatio = contrast(accent, surface);
  notes.push(
    accentRatio >= MIN_TEXT
      ? `Accent can be used as text (${accentRatio.toFixed(1)}:1).`
      : accentRatio >= MIN_UI
        ? `Accent is used as a stripe only (${accentRatio.toFixed(1)}:1).`
        : `Accent is faint as a stripe (${accentRatio.toFixed(1)}:1).`,
  );
  return notes;
}

export function totalsContrastOk(surface: string): boolean {
  return contrast(pickText(surface), surface) >= MIN_TOTALS || contrast(FARM.ink, "#ffffff") >= MIN_TOTALS;
}

export const brandingSaveSchema = z.object({
  name: z.string().trim().min(1, "Give your stand a name").max(60),
  tagline: z.string().trim().max(80).default(""),
  taglineOverride: z.string().trim().max(80).default(""),
  branding: brandingSchema,
  useOwnColors: z.boolean().default(false),
  signBg: hex.optional(),
  signFg: hex.optional(),
  showPhoto: z.boolean().optional(),
});
export type BrandingSave = z.infer<typeof brandingSaveSchema>;
