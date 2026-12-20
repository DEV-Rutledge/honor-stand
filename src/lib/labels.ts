import { z } from "zod";

/** Everything in inches internally. 1 in = 25.4 mm. */
export const MM = 1 / 25.4;

export interface Sheet {
  id: string;
  name: string;
  pageW: number;
  pageH: number;
  labelW: number;
  labelH: number;
  round: boolean;
  cols: number;
  rows: number;
  top: number;
  left: number;
  colPitch: number;
  rowPitch: number;
  /** Measured from the maker's published template (true) or laid out evenly on the sheet (false: print a test page first). */
  measured: boolean;
}

const sheet = (
  s: Omit<Sheet, "round" | "measured"> & { round?: boolean; measured?: boolean },
): Sheet => ({
  round: false,
  measured: true,
  ...s,
});

/** Grid centered on the page with equal gaps, for sheets whose exact template we couldn't confirm. */
function centered(
  id: string,
  name: string,
  w: number,
  h: number,
  cols: number,
  rows: number,
  margin: number,
  round = false,
): Sheet {
  const colGap = cols > 1 ? (8.5 - 2 * margin - cols * w) / (cols - 1) : 0;
  const rowGap = rows > 1 ? (11 - 2 * margin - rows * h) / (rows - 1) : 0;
  return sheet({
    id,
    name,
    pageW: 8.5,
    pageH: 11,
    labelW: w,
    labelH: h,
    round,
    cols,
    rows,
    top: margin,
    left: margin,
    colPitch: w + colGap,
    rowPitch: h + rowGap,
    measured: false,
  });
}

export const SHEETS: Sheet[] = [
  sheet({
    id: "avery-5160",
    name: "Avery 5160 / 8160 · 1 × 2⅝ in · 30 per sheet",
    pageW: 8.5,
    pageH: 11,
    labelW: 2.625,
    labelH: 1,
    cols: 3,
    rows: 10,
    top: 0.5,
    left: 0.1875,
    colPitch: 2.75,
    rowPitch: 1,
  }),
  sheet({
    id: "avery-5167",
    name: "Avery 5167 · ½ × 1¾ in · 80 per sheet (QR only)",
    pageW: 8.5,
    pageH: 11,
    labelW: 1.75,
    labelH: 0.5,
    cols: 4,
    rows: 20,
    top: 0.5,
    left: 0.28125,
    colPitch: 2.0625,
    rowPitch: 0.5,
  }),
  sheet({
    id: "avery-5163",
    name: "Avery 5163 · 2 × 4 in · 10 per sheet",
    pageW: 8.5,
    pageH: 11,
    labelW: 4,
    labelH: 2,
    cols: 2,
    rows: 5,
    top: 0.5,
    left: 0.15625,
    colPitch: 4.1875,
    rowPitch: 2,
  }),
  sheet({
    id: "avery-5164",
    name: "Avery 5164 · 3⅓ × 4 in · 6 per sheet",
    pageW: 8.5,
    pageH: 11,
    labelW: 4,
    labelH: 10 / 3,
    cols: 2,
    rows: 3,
    top: 0.5,
    left: 0.15625,
    colPitch: 4.1875,
    rowPitch: 10 / 3,
  }),
  centered("avery-22806", "Avery 22806 · 2 × 2 in square · 12 per sheet", 2, 2, 3, 4, 0.625),
  centered("avery-94102", "Avery 94102 · 2 × 2 in weatherproof · 12 per sheet", 2, 2, 3, 4, 0.625),
  centered("avery-22805", "Avery 22805 · 1½ × 1½ in square · 24 per sheet", 1.5, 1.5, 4, 6, 0.625),
  centered("avery-22807", "Avery 22807 · 2 in round · 12 per sheet", 2, 2, 3, 4, 0.625, true),
  sheet({
    id: "full-sheet",
    name: "Full sheet · 8½ × 11 in · 1 per sheet",
    pageW: 8.5,
    pageH: 11,
    labelW: 8.5,
    labelH: 11,
    cols: 1,
    rows: 1,
    top: 0,
    left: 0,
    colPitch: 8.5,
    rowPitch: 11,
  }),
  sheet({
    id: "a4-3x8",
    name: "A4 · 70 × 37 mm · 24 per sheet",
    pageW: 210 * MM,
    pageH: 297 * MM,
    labelW: 70 * MM,
    labelH: 37 * MM,
    cols: 3,
    rows: 8,
    top: 0.5 * MM,
    left: 0,
    colPitch: 70 * MM,
    rowPitch: 37 * MM,
  }),
];

// Big enough for tabloid sheets in millimetres; fits() catches anything that doesn't fit the page.
const pos = z.number().finite().min(0).max(1200);
/** A custom sheet the owner types in. Values in the chosen unit. */
export const customSheetSchema = z
  .object({
    unit: z.enum(["in", "mm"]),
    pageW: pos,
    pageH: pos,
    labelW: pos.min(0.1),
    labelH: pos.min(0.1),
    cols: z.number().int().min(1).max(20),
    rows: z.number().int().min(1).max(40),
    top: pos,
    left: pos,
    colGap: pos,
    rowGap: pos,
    round: z.boolean().default(false),
  })
  .transform((c) => {
    const k = c.unit === "mm" ? MM : 1;
    return sheet({
      id: "custom",
      name: "Custom",
      pageW: c.pageW * k,
      pageH: c.pageH * k,
      labelW: c.labelW * k,
      labelH: c.labelH * k,
      cols: c.cols,
      rows: c.rows,
      top: c.top * k,
      left: c.left * k,
      colPitch: (c.labelW + c.colGap) * k,
      rowPitch: (c.labelH + c.rowGap) * k,
      round: c.round,
      measured: false,
    });
  })
  .refine(
    (s) => fits(s),
    "Those labels don't fit on that page. Check the sizes, margins and gaps.",
  );

const EPS = 0.02;
export function fits(s: Sheet): boolean {
  return (
    s.left + (s.cols - 1) * s.colPitch + s.labelW <= s.pageW + EPS &&
    s.top + (s.rows - 1) * s.rowPitch + s.labelH <= s.pageH + EPS &&
    s.colPitch + EPS >= s.labelW &&
    s.rowPitch + EPS >= s.labelH
  );
}

export const perSheet = (s: Sheet) => s.cols * s.rows;

/** Labels smaller than an inch on their short side print the QR code only. */
export const qrOnly = (s: Sheet) => Math.min(s.labelW, s.labelH) < 1;

export interface Placed<T> {
  page: number;
  x: number;
  y: number;
  item: T;
}

/** Places items in reading order, starting at a 1-based position on the first sheet (to reuse partly used sheets). */
export function layout<T>(s: Sheet, items: T[], start = 1, nudge = { x: 0, y: 0 }): Placed<T>[] {
  const n = perSheet(s);
  const first = Math.min(Math.max(1, Math.floor(start)), n) - 1;
  return items.map((item, i) => {
    const slot = first + i;
    const page = Math.floor(slot / n);
    const k = slot % n;
    const col = k % s.cols;
    const row = Math.floor(k / s.cols);
    return {
      page,
      x: s.left + col * s.colPitch + nudge.x,
      y: s.top + row * s.rowPitch + nudge.y,
      item,
    };
  });
}
