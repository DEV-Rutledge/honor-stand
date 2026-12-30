import { FARM } from "./brand-defaults";
import { SHEETS, layout, perSheet, type Sheet } from "./labels";
import type { Payments } from "./payments";
import { contrast, MIN_SIGN_CONTRAST } from "./sign";

/** Product labels keep the original QR options so existing sheets print the same. */
export const LABEL_QR_OPTIONS = {
  type: "svg" as const,
  margin: 2,
  errorCorrectionLevel: "M" as const,
  color: { dark: "#000000", light: "#ffffff" },
};

/** Kit pieces: Q recovery and a 4-module quiet zone, always black on white. */
export const KIT_QR_OPTIONS = {
  type: "svg" as const,
  margin: 4,
  errorCorrectionLevel: "Q" as const,
  color: { dark: "#000000", light: "#ffffff" },
};

export const KIT_PIECES = [
  { id: "full", name: "Full sign" },
  { id: "half", name: "Half-sheet" },
  { id: "stickers", name: "QR stickers" },
  { id: "cards", name: "Price cards" },
] as const;
export type KitPieceId = (typeof KIT_PIECES)[number]["id"];

export const KIT_PAPER = {
  letter: { id: "letter" as const, name: "Letter · 8½ × 11 in", w: 8.5, h: 11 },
  a4: { id: "a4" as const, name: "A4 · 210 × 297 mm", w: 210 / 25.4, h: 297 / 25.4 },
};
export type KitPaperId = keyof typeof KIT_PAPER;

export const KIT_STICKER_SHEET_IDS = [
  "avery-94102",
  "avery-22806",
  "avery-22807",
  "avery-5164",
] as const;
export type KitStickerSheetId = (typeof KIT_STICKER_SHEET_IDS)[number];

export const KIT_STICKER_SHEETS: Sheet[] = KIT_STICKER_SHEET_IDS.map(
  (id) => SHEETS.find((s) => s.id === id)!,
);

export const KIT_CTA = "Scan, pick, pay";
export const KIT_STICKER_CTA = "Scan to shop & pay";
export const PRICE_STALE_NOTE =
  "Printed prices go stale when you change them. Buyers always see today's price when they scan.";

export const KIT_QR_MIN = {
  full: 3,
  half: 2.5,
  cardsQuarter: 1.25,
  cardsHalf: 1.25,
  sticker2: 1.25,
  stickerRound: 1.2,
  sticker5164: 2,
} as const;

export const KIT_QR_TARGET = {
  full: 3.6,
  half: 3,
  cardsQuarter: 1.5,
  cardsHalf: 1.8,
  sticker2: 1.4,
  stickerRound: 1.3,
  sticker5164: 2.2,
} as const;

export const KIT_MASCOT_SRC = "/mascot/mascot-idle-512.png";
export const KIT_WOOD = FARM.wood;

export type KitTarget = "buyer" | "today";

export function kitStandUrl(origin: string, slug: string, target: KitTarget = "buyer"): string {
  const base = `${origin.replace(/\/$/, "")}/s/${slug}`;
  return target === "today" ? `${base}/today` : base;
}

export function kitItemUrl(origin: string, slug: string, productId: string): string {
  return `${kitStandUrl(origin, slug, "buyer")}?i=${encodeURIComponent(productId)}`;
}

export function kitSectionUrl(origin: string, slug: string, sectionKey: string): string {
  return `${kitStandUrl(origin, slug, "buyer")}?section=${encodeURIComponent(sectionKey)}`;
}

export function plainUrl(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

export function paymentLines(p: Payments): string[] {
  const out: string[] = [];
  if (p.venmo) out.push(`Venmo @${p.venmo}`);
  if (p.cashapp) out.push(`Cash App $${p.cashapp}`);
  if (p.paypal) out.push(`PayPal ${p.paypal}`);
  if (p.square) out.push("Card");
  if (p.cash) out.push("Cash");
  return out;
}

export function kitPayStep(opts: {
  cardReady: boolean;
  cash: boolean;
  venmo: boolean;
}): string {
  if (!opts.cardReady) return "Pay on your phone.";
  const extras = [opts.cash ? "cash" : null, opts.venmo ? "Venmo" : null].filter(Boolean);
  if (extras.length === 0) return "Pay on your phone by card.";
  if (extras.length === 1) return `Pay on your phone by card, or with ${extras[0]}.`;
  return "Pay on your phone by card, or with cash or Venmo.";
}

export const KIT_STEPS = [
  { title: "Scan", rest: "the code with your phone camera." },
  { title: "Pick", rest: "what you're taking." },
  { title: "Pay", rest: "on your phone." },
] as const;

export function qrSizeWarning(piece: string, sizeIn: number, minIn: number): string | null {
  if (sizeIn + 1e-6 >= minIn) return null;
  return `The QR code on this ${piece} is ${sizeIn.toFixed(2)} in, below the ${minIn} in minimum. Turn off the photo, mascot or footer, or pick a larger piece, so buyers can scan it.`;
}

export function stickerQrMin(sheet: Sheet): number {
  if (sheet.round) return KIT_QR_MIN.stickerRound;
  if (sheet.id === "avery-5164") return KIT_QR_MIN.sticker5164;
  return KIT_QR_MIN.sticker2;
}

export function stickerQrTarget(sheet: Sheet): number {
  if (sheet.round) return KIT_QR_TARGET.stickerRound;
  if (sheet.id === "avery-5164") return KIT_QR_TARGET.sticker5164;
  return KIT_QR_TARGET.sticker2;
}

/** Quiet zone must sit inside a round label: the QR square's diagonal fits in the circle. */
export function roundQuietZoneFits(qrIn: number, diameterIn: number): boolean {
  return qrIn * Math.SQRT2 <= diameterIn + 1e-6;
}

export function halfSheetLayout(paper: KitPaperId) {
  const page = KIT_PAPER[paper];
  const halfH = page.h / 2;
  return {
    pageW: page.w,
    pageH: page.h,
    halves: [
      { x: 0, y: 0, w: page.w, h: halfH },
      { x: 0, y: halfH, w: page.w, h: halfH },
    ],
    cut: { x: 0, y: halfH, w: page.w },
  };
}

export function priceCardLayout(paper: KitPaperId, kind: "quarter" | "half") {
  const page = KIT_PAPER[paper];
  if (kind === "half") {
    const h = page.h / 2;
    return {
      pageW: page.w,
      pageH: page.h,
      cards: [
        { x: 0, y: 0, w: page.w, h },
        { x: 0, y: h, w: page.w, h },
      ],
      cuts: [{ x: 0, y: h, w: page.w, vertical: false }],
      perPage: 2,
    };
  }
  const w = page.w / 2;
  const h = page.h / 2;
  return {
    pageW: page.w,
    pageH: page.h,
    cards: [
      { x: 0, y: 0, w, h },
      { x: w, y: 0, w, h },
      { x: 0, y: h, w, h },
      { x: w, y: h, w, h },
    ],
    cuts: [
      { x: w, y: 0, w: 0, h: page.h, vertical: true },
      { x: 0, y: h, w: page.w, h: 0, vertical: false },
    ],
    perPage: 4,
  };
}

export function stickerLayout(
  sheet: Sheet,
  copies: number,
  start = 1,
  nudge = { x: 0, y: 0 },
) {
  const items = Array.from({ length: Math.max(0, copies) }, (_, i) => i);
  return layout(sheet, items, start, nudge);
}

export function stickerPages(sheet: Sheet, copies: number, start = 1): number {
  const placed = stickerLayout(sheet, copies, start);
  return placed.length ? Math.max(...placed.map((p) => p.page)) + 1 : 0;
}

export { perSheet };

export function kitContrastOk(bg: string, fg: string): boolean {
  return contrast(bg, fg) >= MIN_SIGN_CONTRAST;
}

/** Spec color pairs used on kit pieces. Wood is the code value #684828. */
export const KIT_CONTRAST_PAIRS = [
  { name: "Ink on Cream", fg: FARM.ink, bg: FARM.cream },
  { name: "Ink on Sign white", fg: FARM.ink, bg: "#fffdf7" },
  { name: "Stand green on Cream", fg: FARM.fieldGreen, bg: FARM.cream },
  { name: "White on Stand green", fg: "#ffffff", bg: FARM.fieldGreen },
  { name: "Cream on Hollow navy", fg: FARM.cream, bg: "#1f3f5b" },
  { name: "Tomato on Cream", fg: FARM.tomato, bg: FARM.cream },
  { name: "Wood on Cream", fg: FARM.wood, bg: FARM.cream },
  { name: "Ink on Butter", fg: FARM.ink, bg: FARM.butter },
] as const;

export function fitFullSignQr(opts: {
  paper: KitPaperId;
  photo: boolean;
  mascot: boolean;
  footer: boolean;
}): { qr: number; photo: boolean; mascot: boolean; footer: boolean; warning: string | null } {
  const page = KIT_PAPER[opts.paper];
  let photo = opts.photo;
  let mascot = opts.mascot;
  let footer = opts.footer;
  const reserved = () =>
    0.9 + (photo ? 1.6 : 0) + (mascot ? 0.9 : 0) + (footer ? 0.35 : 0) + 2.4;
  let qr = Math.min(KIT_QR_TARGET.full, page.h - reserved());
  if (qr < KIT_QR_MIN.full && photo) {
    photo = false;
    qr = Math.min(KIT_QR_TARGET.full, page.h - reserved());
  }
  if (qr < KIT_QR_MIN.full && mascot) {
    mascot = false;
    qr = Math.min(KIT_QR_TARGET.full, page.h - reserved());
  }
  if (qr < KIT_QR_MIN.full && footer) {
    footer = false;
    qr = Math.min(KIT_QR_TARGET.full, page.h - reserved());
  }
  qr = Math.max(0, Math.min(KIT_QR_TARGET.full, qr));
  return {
    qr,
    photo,
    mascot,
    footer,
    warning: qrSizeWarning("full sign", qr, KIT_QR_MIN.full),
  };
}

export function fitHalfSheetQr(paper: KitPaperId): { qr: number; warning: string | null } {
  const halfH = KIT_PAPER[paper].h / 2;
  const qr = Math.min(KIT_QR_TARGET.half, halfH - 1.4);
  return { qr, warning: qrSizeWarning("half-sheet", qr, KIT_QR_MIN.half) };
}
