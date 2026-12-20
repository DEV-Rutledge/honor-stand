import { describe, expect, it } from "vitest";
import { customSheetSchema, fits, layout, MM, perSheet, qrOnly, SHEETS } from "@/lib/labels";
import { parsePrice } from "@/lib/money";
import { EMPTY_PAYMENTS, enabledMethods, paymentLink, paymentNote } from "@/lib/payments";
import { contrast, SIGN_THEMES, sniffImage } from "@/lib/sign";

describe("payment links", () => {
  const p = {
    ...EMPTY_PAYMENTS,
    venmo: "sunny-acres",
    cashapp: "SunnyAcres",
    paypal: "sunny",
    square: "https://square.link/u/abc",
  };
  const note = paymentNote(42, [
    { name: "Eggs", qty: 2 },
    { name: "Honey", qty: 1 },
  ]);

  it("puts the invoice number and items in the Venmo note", () => {
    expect(note).toBe("Honor Stand #42: 2 Eggs, 1 Honey");
    const u = new URL(paymentLink("venmo", p, 1400, note)!);
    expect(u.origin + u.pathname).toBe("https://venmo.com/u/sunny-acres");
    expect(Object.fromEntries(u.searchParams)).toEqual({ txn: "pay", amount: "14.00", note });
  });

  it("pre-fills amounts for Cash App and PayPal, uses the owner's own Square link, none for cash", () => {
    expect(paymentLink("cashapp", p, 1400, note)).toBe("https://cash.app/$SunnyAcres/14.00");
    expect(paymentLink("paypal", p, 1400, note)).toBe("https://paypal.me/sunny/14.00USD");
    expect(paymentLink("square", p, 1400, note)).toBe("https://square.link/u/abc");
    expect(paymentLink("cash", p, 1400, note)).toBeNull();
    expect(paymentLink("venmo", EMPTY_PAYMENTS, 1400, note)).toBeNull();
  });

  it("caps long notes", () => {
    expect(
      paymentNote(
        7,
        Array.from({ length: 40 }, () => ({ name: "Heirloom tomatoes", qty: 1 })),
      ).length,
    ).toBeLessThanOrEqual(200);
  });

  it("lists only the options the owner turned on", () => {
    expect(enabledMethods(EMPTY_PAYMENTS)).toEqual(["cash"]);
    expect(enabledMethods({ ...p, cash: false })).toEqual(["venmo", "cashapp", "paypal", "square"]);
  });

  it("parses prices", () => {
    expect(parsePrice("$8.50")).toBe(850);
    expect(parsePrice("8")).toBe(800);
    expect(parsePrice("abc")).toBeNull();
    expect(parsePrice("2000")).toBeNull();
  });
});

describe("label sheets (criterion 8)", () => {
  it.each(SHEETS.map((s) => [s.name, s] as const))("%s fits its page", (_n, s) => {
    expect(fits(s)).toBe(true);
  });

  it("matches the published Avery 5160 layout", () => {
    const s = SHEETS.find((x) => x.id === "avery-5160")!;
    expect(perSheet(s)).toBe(30);
    const placed = layout(
      s,
      Array.from({ length: 31 }, (_, i) => i),
    );
    expect(placed[0]).toMatchObject({ page: 0, x: 0.1875, y: 0.5 });
    expect(placed[2]).toMatchObject({ page: 0, x: 0.1875 + 2 * 2.75, y: 0.5 });
    expect(placed[3]).toMatchObject({ page: 0, x: 0.1875, y: 1.5 });
    expect(placed[30]).toMatchObject({ page: 1, x: 0.1875, y: 0.5 });
  });

  it("starts partway through a used sheet and applies a nudge", () => {
    const s = SHEETS.find((x) => x.id === "avery-5160")!;
    const [first] = layout(s, ["a"], 5, { x: 0.05, y: -0.05 });
    expect(first!.x).toBeCloseTo(0.1875 + 2.75 + 0.05);
    expect(first!.y).toBeCloseTo(1.5 - 0.05);
  });

  it("A4 labels are 70 × 37 mm within 1 mm", () => {
    const s = SHEETS.find((x) => x.id === "a4-3x8")!;
    expect(Math.abs(s.labelW / MM - 70)).toBeLessThan(1);
    expect(Math.abs(s.labelH / MM - 37)).toBeLessThan(1);
  });

  it("small labels print the QR only", () => {
    expect(qrOnly(SHEETS.find((x) => x.id === "avery-5167")!)).toBe(true);
    expect(qrOnly(SHEETS.find((x) => x.id === "avery-5160")!)).toBe(false);
  });

  it("accepts a custom sheet in mm and refuses one that doesn't fit", () => {
    const ok = customSheetSchema.safeParse({
      unit: "mm",
      pageW: 210,
      pageH: 297,
      labelW: 50,
      labelH: 30,
      cols: 4,
      rows: 9,
      top: 10,
      left: 5,
      colGap: 0,
      rowGap: 0,
    });
    expect(ok.success).toBe(true);
    const bad = customSheetSchema.safeParse({
      unit: "in",
      pageW: 8.5,
      pageH: 11,
      labelW: 3,
      labelH: 1,
      cols: 3,
      rows: 10,
      top: 0.5,
      left: 0.5,
      colGap: 0.2,
      rowGap: 0,
    });
    expect(bad.success).toBe(false);
  });
});

describe("sign", () => {
  it.each(SIGN_THEMES.map((t) => [t.name, t] as const))("%s reaches 7:1", (_n, t) => {
    expect(contrast(t.bg, t.fg)).toBeGreaterThanOrEqual(7);
  });

  it("identifies logos by their bytes", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      "image/png",
    );
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
});
