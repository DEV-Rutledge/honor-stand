import { expect, test } from "@playwright/test";
import { addProduct, buyerPage, productId, setVenmoAndCash, startStand } from "./helpers";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function pngSize(buf: Buffer): { width: number; height: number } {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("live page lists items, share tags, and updates after a sale without reload", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { slug } = await startStand(page, "Live Eggs");
  await addProduct(page, "Eggs", "6", "1");
  await addProduct(page, "Honey", "12");
  await setVenmoAndCash(page, "live-eggs");

  const live = await buyerPage(browser, baseURL);
  await live.goto(`/s/${slug}/today`);
  await expect(live.getByRole("heading", { name: "Live Eggs" })).toBeVisible();
  await expect(live.getByText("At the stand today")).toBeVisible();
  await expect(live.getByText("1 left · Low")).toBeVisible();
  await expect(live.getByRole("link", { name: "At the stand? Pay here" })).toBeVisible();
  await expect(live.getByRole("button", { name: /Add / })).toHaveCount(0);
  await expect(live.getByRole("button", { name: /Pay / })).toHaveCount(0);

  const html = await live.content();
  expect(html).toContain('property="og:title"');
  expect(html).toContain("At the stand today: Live Eggs");
  expect(html).toContain('name="twitter:card"');
  expect(html).toContain("summary_large_image");
  expect(html).toMatch(/opengraph-image\?v=\d+/);

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByRole("link", { name: "Share what's here today" })).toBeVisible();
  const eggs = await productId(buyer, "Eggs");
  await buyer.getByRole("button", { name: "Add Eggs" }).click();
  await buyer.getByRole("button", { name: "Pay $6.00" }).click();
  await buyer.getByRole("button", { name: /with Cash/ }).click();
  await expect(buyer.getByRole("dialog")).toBeVisible();

  await expect(live.getByTestId(`avail-${eggs}`)).toHaveText("Sold out", { timeout: 45_000 });
  await expect(live.getByText("Sold out", { exact: true }).first()).toBeVisible();

  await buyer.getByRole("button", { name: "I changed my mind (cancel this order)" }).click();
  await expect(live.getByTestId(`avail-${eggs}`)).toHaveText("1 left · Low", { timeout: 45_000 });
});

test("farmer share card, counts toggle, closed stand, photos and demo live page", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const { slug } = await startStand(page, "Share Farm");
  await addProduct(page, "Jam", "7", "8");
  await page.goto("/manage");
  await expect(page.getByRole("heading", { name: "Share today's stand" })).toBeVisible();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("status")).toContainText("Link copied");
  await page.getByRole("button", { name: "Copy text" }).click();
  await expect(page.getByRole("status")).toContainText("Text copied");

  const origin = new URL(baseURL!).origin;
  const before = await page.request.get(`/api/s/${slug}/today`);
  expect(before.headers()["cache-control"]).toContain("s-maxage=15");
  const body = await before.json();
  expect(body.items[0].count).toBe(8);
  expect(JSON.stringify(body)).not.toMatch(/invoice|token|stripe|owner_key/i);

  await page.getByLabel("Show exact counts on the live page").uncheck();
  await expect(page.getByLabel("Show exact counts on the live page")).not.toBeChecked();
  const hidden = await page.request.get(`/api/s/${slug}/today`);
  const hiddenBody = await hidden.json();
  expect(hiddenBody.items[0].count).toBeUndefined();
  expect(hiddenBody.items[0].label).toBe("In stock");

  const live = await buyerPage(browser, baseURL);
  await live.goto(`/s/${slug}/today`);
  await expect(live.getByText("In stock")).toBeVisible();
  await expect(live.getByText("8 left")).toHaveCount(0);

  await page.getByLabel("Stand is closed right now").check();
  await live.goto(`/s/${slug}/today`);
  await expect(live.getByText("The stand is closed right now.")).toBeVisible();
  await expect(live.getByRole("link", { name: "At the stand? Pay here" })).toHaveCount(0);
  await live.goto(`/s/${slug}`);
  await expect(live.getByRole("button", { name: "Add Jam" })).toBeVisible();

  await page.goto("/manage/products");
  await page.getByLabel("Add photo of Jam").setInputFiles({
    name: "jam.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  });
  await expect(page.getByLabel("Replace photo of Jam")).toBeVisible();

  const og = await page.request.get(`/s/${slug}/today/opengraph-image?v=1`);
  expect(og.ok()).toBe(true);
  expect(og.headers()["content-type"]).toContain("image/png");
  const img = Buffer.from(await og.body());
  expect(pngSize(img)).toEqual({ width: 1200, height: 630 });

  await live.goto("/s/sunny-acres/today");
  await expect(live.getByRole("status")).toContainText("Demo stand");
  await expect(live.getByRole("heading", { name: "Eggs" })).toBeVisible();
  await expect(live.getByText("Eggs (dozen)")).toBeVisible();
  await live.goto("/s/demo/today");
  await expect(live).toHaveURL(/\/s\/sunny-acres\/today/);

  await live.goto("/s/does-not-exist-stand/today");
  await expect(live.getByRole("heading", { name: /couldn't find that stand/i })).toBeVisible();

  const stranger = await buyerPage(browser, baseURL);
  const denied = await stranger.request.put("/api/manage/live", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { showCounts: false, closed: true },
  });
  expect(denied.status()).toBe(401);

  const svg = await page.request.put(`/api/manage/products/${hiddenBody.items[0].id}/photo`, {
    headers: { Origin: origin, "Content-Type": "image/svg+xml" },
    data: "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
  });
  expect(svg.status()).toBe(415);
});

test("empty stand live page and keyboard share controls", async ({ page, browser, baseURL }) => {
  const { slug } = await startStand(page, "Empty Live");
  const live = await buyerPage(browser, baseURL);
  await live.goto(`/s/${slug}/today`);
  await expect(live.getByText("Nothing is listed right now. Check back soon.")).toBeVisible();
  await live.getByRole("button", { name: "Copy link" }).focus();
  await expect(live.getByRole("button", { name: "Copy link" })).toBeFocused();
});
