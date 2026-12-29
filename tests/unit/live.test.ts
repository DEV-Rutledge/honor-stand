import { describe, expect, it } from "vitest";
import {
  availabilityLabel,
  availabilityOf,
  DEFAULT_LIVE,
  ogDescription,
  parseLiveSettings,
  publicCount,
  smsShareText,
} from "@/lib/live";
import {
  assertUpload,
  ImageRejected,
  MAX_ITEM_PHOTO_BYTES,
  MAX_ITEM_PHOTO_EDGE,
} from "@/lib/image";
import { buyerCancel, createInvoice } from "@/services/invoices";
import { livePublicForStand, publicLiveJson, saveLiveSettings } from "@/services/live";
import { setProductPhoto } from "@/services/product-photos";
import { addProduct, moveProduct, setHidden, updateProduct } from "@/services/products";
import { createStand, standById } from "@/services/stands";
import { freshDb } from "./db";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function setup() {
  const db = await freshDb();
  const { stand } = await createStand(db, {
    name: "Live Farm",
    timeZone: "America/Chicago",
    clientId: "live-1",
  });
  return { db, stand };
}

describe("availability", () => {
  it("maps counts on and off, low stock, negative stock, untracked and marked sold out", () => {
    expect(availabilityLabel({ stock: 12, soldOut: false }, true)).toBe("12 left");
    expect(availabilityLabel({ stock: 2, soldOut: false }, true)).toBe("2 left · Low");
    expect(availabilityLabel({ stock: 0, soldOut: false }, true)).toBe("Sold out");
    expect(availabilityLabel({ stock: -2, soldOut: false }, true)).toBe("Sold out");
    expect(availabilityLabel({ stock: null, soldOut: false }, true)).toBe("In stock");
    expect(availabilityLabel({ stock: 8, soldOut: true }, true)).toBe("Sold out");
    expect(availabilityLabel({ stock: 12, soldOut: false }, false)).toBe("In stock");
    expect(availabilityLabel({ stock: 2, soldOut: false }, false)).toBe("Low");
    expect(availabilityOf({ stock: 3, soldOut: false })).toBe("low");
    expect(publicCount({ stock: 4, soldOut: false }, false)).toBeUndefined();
    expect(publicCount({ stock: 4, soldOut: false }, true)).toBe(4);
  });
});

describe("live settings and share text", () => {
  it("falls back to defaults when live JSON is bad", () => {
    expect(parseLiveSettings({ showCounts: "nope" })).toEqual(DEFAULT_LIVE);
    expect(parseLiveSettings(null)).toEqual(DEFAULT_LIVE);
  });

  it("reads live settings stored as a jsonb string", () => {
    expect(parseLiveSettings('{"showCounts":false,"closed":true}')).toEqual({
      showCounts: false,
      closed: true,
    });
  });

  it("writes SMS text for open, sold-out and closed stands", () => {
    const url = "https://example.test/s/farm/today?v=3";
    expect(
      smsShareText({
        standName: "Hill Farm",
        closed: false,
        items: [
          { name: "Eggs", availability: "in_stock" },
          { name: "Sourdough", availability: "low" },
          { name: "Honey", availability: "in_stock" },
          { name: "Jam", availability: "sold_out" },
        ],
        url,
      }),
    ).toBe(`Hill Farm today: Eggs, Sourdough, Honey. See what's left: ${url}`);
    expect(
      smsShareText({
        standName: "Hill Farm",
        closed: false,
        items: [{ name: "Eggs", availability: "sold_out" }],
        url,
      }),
    ).toBe(`Hill Farm: sold out for today. See the stand: ${url}`);
    expect(
      smsShareText({
        standName: "Hill Farm",
        closed: true,
        items: [{ name: "Eggs", availability: "in_stock" }],
        url,
      }),
    ).toBe(`Hill Farm is closed right now. See the stand: ${url}`);
  });

  it("describes the share card from in-stock items", () => {
    const changedAt = new Date(Date.now() - 10 * 60_000).toISOString();
    expect(
      ogDescription({
        closed: false,
        items: [
          { name: "Eggs (dozen)", priceCents: 600, availability: "in_stock" },
          { name: "Honey", priceCents: 1200, availability: "in_stock" },
        ],
        changedAt,
      }),
    ).toMatch(/Eggs \(dozen\) \$6\.00 · Honey \$12\.00\. Updated 10 min ago\./);
    expect(ogDescription({ closed: true, items: [], changedAt })).toBe(
      "The stand is closed right now.",
    );
  });
});

describe("live version bumps", () => {
  it("bumps on invoice create and buyer cancel, product edits, photos and live settings", async () => {
    const { db, stand } = await setup();
    const start = (await standById(db, stand.id))!;
    expect(start.liveVersion).toBe(0);

    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 2 });
    expect((await standById(db, stand.id))!.liveVersion).toBe(1);

    await updateProduct(db, stand.id, eggs.id, {
      name: "Eggs",
      priceCents: 600,
      stock: 1,
      soldOut: false,
    });
    await setHidden(db, stand.id, eggs.id, true);
    await setHidden(db, stand.id, eggs.id, false);
    const honey = await addProduct(db, stand.id, { name: "Honey", priceCents: 1200 });
    await moveProduct(db, stand.id, honey.id, -1);

    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    const afterSale = (await standById(db, stand.id))!;
    await buyerCancel(db, inv.token);
    const afterCancel = (await standById(db, stand.id))!;
    expect(afterCancel.liveVersion).toBeGreaterThan(afterSale.liveVersion);

    await setProductPhoto(db, stand.id, eggs.id, PNG_1PX, "image/png");
    await setProductPhoto(db, stand.id, eggs.id, null, null);
    await saveLiveSettings(db, stand.id, { showCounts: false, closed: true });

    const end = (await standById(db, stand.id))!;
    expect(end.liveVersion).toBeGreaterThan(afterCancel.liveVersion);
    expect(end.live).toEqual({ showCounts: false, closed: true });
    expect(new Date(end.liveChangedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(start.liveChangedAt).getTime(),
    );
  });
});

describe("public live JSON", () => {
  it("omits count when counts are off and never includes invoice or sales fields", async () => {
    const { db, stand } = await setup();
    await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 5 });
    await saveLiveSettings(db, stand.id, { showCounts: false, closed: false });
    const fresh = (await standById(db, stand.id))!;
    const json = publicLiveJson(await livePublicForStand(db, fresh));
    const raw = JSON.stringify(json);
    expect(json.items[0]?.count).toBeUndefined();
    expect(json.items[0]?.label).toBe("In stock");
    expect(raw).not.toMatch(/invoice|token|payment|revenue|owner|stripe|sales/i);
    expect(raw).not.toContain("count");
  });
});

describe("item photo validation", () => {
  it("rejects SVG and files over 150 KB or 800 px", () => {
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    expect(() =>
      assertUpload(svg, {
        maxBytes: MAX_ITEM_PHOTO_BYTES,
        maxEdge: MAX_ITEM_PHOTO_EDGE,
        label: "Item photos",
      }),
    ).toThrow(ImageRejected);
    const big = new Uint8Array(MAX_ITEM_PHOTO_BYTES + 1);
    big.set(PNG_1PX);
    expect(() =>
      assertUpload(big, {
        maxBytes: MAX_ITEM_PHOTO_BYTES,
        maxEdge: MAX_ITEM_PHOTO_EDGE,
        label: "Item photos",
      }),
    ).toThrow(/150 KB/);
  });
});
