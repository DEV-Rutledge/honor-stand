import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import QRCode from "qrcode";
import {
  fitFullSignQr,
  fitHalfSheetQr,
  halfSheetLayout,
  KIT_CONTRAST_PAIRS,
  KIT_QR_MIN,
  KIT_QR_OPTIONS,
  KIT_STICKER_SHEETS,
  KIT_WOOD,
  kitItemUrl,
  kitPayStep,
  kitSectionUrl,
  kitStandUrl,
  LABEL_QR_OPTIONS,
  paymentLines,
  priceCardLayout,
  qrSizeWarning,
  roundQuietZoneFits,
  stickerLayout,
  stickerQrMin,
  stickerQrTarget,
} from "@/lib/kit";
import { EMPTY_PAYMENTS } from "@/lib/payments";
import { contrast, defaultSign, signSchema } from "@/lib/sign";
import { createStand, standById, updateSign } from "@/services/stands";
import { freshDb } from "./db";

function rasterQr(text: string, inches: number, opts: typeof KIT_QR_OPTIONS | typeof LABEL_QR_OPTIONS) {
  const qr = QRCode.create(text, { errorCorrectionLevel: opts.errorCorrectionLevel });
  const n = qr.modules.size;
  const dim = n + opts.margin * 2;
  const px = Math.max(dim, Math.round(inches * 96));
  const scale = Math.max(1, Math.floor(px / dim));
  const size = dim * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  data.fill(255);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (!qr.modules.get(row, col)) continue;
      const x0 = (col + opts.margin) * scale;
      const y0 = (row + opts.margin) * scale;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const i = ((y0 + y) * size + (x0 + x)) * 4;
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
        }
      }
    }
  }
  return { data, size };
}

describe("kit options and old sign JSON", () => {
  it("fills kit defaults when an old sign has none of the new keys", () => {
    const parsed = signSchema.parse({
      title: "Sunny Acres",
      tagline: "Fresh from our farm",
      footer: "Thank you",
      bg: "#ffffff",
      fg: "#111111",
      showPayments: true,
      size: "letter",
    });
    expect(parsed.kitTarget).toBe("buyer");
    expect(parsed.kitSteps).toBe(true);
    expect(parsed.kitMascot).toBe(false);
    expect(parsed.kitPaper).toBe("letter");
    expect(defaultSign("Sunny Acres").kitMascot).toBe(false);
  });

  it("keeps kit choices when the Stand sign tab saves without those keys", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, {
      name: "Kit Farm",
      timeZone: "America/Chicago",
      clientId: "kit-save",
    });
    await updateSign(db, stand.id, {
      ...stand.sign,
      kitTarget: "today",
      kitMascot: true,
      kitPaper: "a4",
    });
    await updateSign(db, stand.id, { title: "Kit Farm Stand", bg: "#ffffff", fg: "#111111" });
    const again = await standById(db, stand.id);
    expect(again?.sign.kitTarget).toBe("today");
    expect(again?.sign.kitMascot).toBe(true);
    expect(again?.sign.kitPaper).toBe("a4");
    expect(again?.sign.title).toBe("Kit Farm Stand");
  });
});

describe("kit URLs", () => {
  const origin = "https://honorstand.example";
  it("builds clean buyer, today, item and section URLs with no tracking params", () => {
    expect(kitStandUrl(origin, "sunny-acres")).toBe("https://honorstand.example/s/sunny-acres");
    expect(kitStandUrl(origin, "sunny-acres", "today")).toBe(
      "https://honorstand.example/s/sunny-acres/today",
    );
    expect(kitItemUrl(origin, "sunny-acres", "abc")).toBe(
      "https://honorstand.example/s/sunny-acres?i=abc",
    );
    expect(kitSectionUrl(origin, "sunny-acres", "eggs")).toBe(
      "https://honorstand.example/s/sunny-acres?section=eggs",
    );
    expect(kitSectionUrl(origin, "sunny-acres", "custom:Honey")).toBe(
      "https://honorstand.example/s/sunny-acres?section=custom%3AHoney",
    );
    for (const url of [
      kitStandUrl(origin, "sunny-acres"),
      kitStandUrl(origin, "sunny-acres", "today"),
      kitItemUrl(origin, "sunny-acres", "abc"),
    ]) {
      expect(url).not.toMatch(/src=/);
    }
  });
});

describe("payment lines and pay step", () => {
  it("lists only methods the farmer turned on", () => {
    expect(paymentLines(EMPTY_PAYMENTS)).toEqual(["Cash"]);
    expect(
      paymentLines({
        venmo: "sunny",
        cashapp: "SunnyAcres",
        paypal: "sunnyacres",
        square: "https://square.link/u/abc",
        cash: false,
      }),
    ).toEqual(["Venmo @sunny", "Cash App $SunnyAcres", "PayPal sunnyacres", "Card"]);
    expect(paymentLines({ ...EMPTY_PAYMENTS, cash: false })).toEqual([]);
  });

  it("keeps the default pay step unless card is ready", () => {
    expect(kitPayStep({ cardReady: false, cash: true, venmo: true })).toBe("Pay on your phone.");
    expect(kitPayStep({ cardReady: true, cash: true, venmo: true })).toBe(
      "Pay on your phone by card, or with cash or Venmo.",
    );
    expect(kitPayStep({ cardReady: true, cash: true, venmo: false })).toBe(
      "Pay on your phone by card, or with cash.",
    );
  });
});

describe("QR options, size and decode", () => {
  it("uses Q and a 4-module quiet zone for kit codes, and leaves labels on M / margin 2", () => {
    expect(KIT_QR_OPTIONS).toMatchObject({
      margin: 4,
      errorCorrectionLevel: "Q",
      color: { dark: "#000000", light: "#ffffff" },
    });
    expect(LABEL_QR_OPTIONS).toMatchObject({ margin: 2, errorCorrectionLevel: "M" });
  });

  it("warns when a piece is below its minimum QR size", () => {
    expect(qrSizeWarning("full sign", 3.6, KIT_QR_MIN.full)).toBeNull();
    expect(qrSizeWarning("full sign", 2.4, KIT_QR_MIN.full)).toMatch(/below the 3 in minimum/);
    expect(fitFullSignQr({ paper: "letter", photo: false, mascot: false, footer: true }).qr).toBeGreaterThanOrEqual(
      KIT_QR_MIN.full,
    );
    expect(fitHalfSheetQr("letter").qr).toBeGreaterThanOrEqual(KIT_QR_MIN.half);
    expect(fitHalfSheetQr("a4").warning).toBeNull();
  });

  it("decodes each kit QR at its print size", () => {
    const url = "https://honorstand.example/s/sunny-acres";
    for (const inches of [3.6, 3, 1.5, 1.4, 1.3, 2.2]) {
      const { data, size } = rasterQr(url, inches, KIT_QR_OPTIONS);
      expect(jsQR(data, size, size)?.data, `${inches} in`).toBe(url);
    }
    const today = "https://honorstand.example/s/sunny-acres/today";
    const decoded = rasterQr(today, 3.6, KIT_QR_OPTIONS);
    expect(jsQR(decoded.data, decoded.size, decoded.size)?.data).toBe(today);
  });
});

describe("layouts", () => {
  it("stacks two half-sheet faces with a cut across the middle", () => {
    const letter = halfSheetLayout("letter");
    expect(letter.pageW).toBe(8.5);
    expect(letter.pageH).toBe(11);
    expect(letter.halves).toHaveLength(2);
    expect(letter.halves[0]).toMatchObject({ y: 0, h: 5.5 });
    expect(letter.halves[1]).toMatchObject({ y: 5.5, h: 5.5 });
    expect(letter.cut.y).toBe(5.5);
    const a4 = halfSheetLayout("a4");
    expect(a4.cut.y).toBeCloseTo(a4.pageH / 2);
  });

  it("places quarter and half price cards with cut lines on the boundaries", () => {
    const quarter = priceCardLayout("letter", "quarter");
    expect(quarter.cards).toHaveLength(4);
    expect(quarter.cards[0]).toMatchObject({ w: 4.25, h: 5.5 });
    expect(quarter.cuts).toHaveLength(2);
    const half = priceCardLayout("letter", "half");
    expect(half.cards).toHaveLength(2);
    expect(half.perPage).toBe(2);
  });

  it("lays stickers on each offered sheet and keeps the round quiet zone inside the circle", () => {
    for (const sheet of KIT_STICKER_SHEETS) {
      const placed = stickerLayout(sheet, 3, 1);
      expect(placed).toHaveLength(3);
      expect(placed[0]).toMatchObject({ page: 0, x: sheet.left, y: sheet.top });
      const qr = stickerQrTarget(sheet);
      expect(qr).toBeGreaterThanOrEqual(stickerQrMin(sheet));
      if (sheet.round) expect(roundQuietZoneFits(qr, sheet.labelW)).toBe(true);
    }
    const started = stickerLayout(KIT_STICKER_SHEETS[0]!, 1, 4);
    expect(started[0]!.x).toBe(KIT_STICKER_SHEETS[0]!.left);
    expect(started[0]!.y).toBeGreaterThan(KIT_STICKER_SHEETS[0]!.top);
  });
});

describe("kit contrast", () => {
  it("keeps Wood at the code value and every kit pair at 4.5:1", () => {
    expect(KIT_WOOD).toBe("#684828");
    for (const pair of KIT_CONTRAST_PAIRS) {
      expect(contrast(pair.bg, pair.fg), pair.name).toBeGreaterThanOrEqual(4.5);
    }
  });
});
