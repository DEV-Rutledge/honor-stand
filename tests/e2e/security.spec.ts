import { expect, test } from "@playwright/test";
import { addProduct, buyerPage, productId, startStand } from "./helpers";

test("one owner can't read or change another stand (criterion 10)", async ({
  page,
  browser,
  baseURL,
}) => {
  const a = await startStand(page, "Stand A");
  await addProduct(page, "Apples", "5");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${a.slug}`);
  const apples = await productId(buyer, "Apples");

  const other = await buyerPage(browser, baseURL);
  await startStand(other, "Stand B");
  const origin = new URL(baseURL!).origin;
  const res = await other.request.patch(`/api/manage/products/${apples}`, {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { action: "update", product: { name: "Mine now", priceCents: 1 } },
  });
  expect(res.status()).toBe(404);
  await buyer.reload();
  await expect(buyer.locator("ul[aria-label='For sale']")).toContainText("Apples");
});

test("owner API refuses other sites and signed-out callers", async ({ page, browser, baseURL }) => {
  await startStand(page, "Origin Test");
  const noOrigin = await page.request.post("/api/manage/products", {
    headers: { Origin: "https://evil.example.com", "Content-Type": "application/json" },
    data: { name: "x", priceCents: 1 },
  });
  expect(noOrigin.status()).toBe(403);

  const stranger = await buyerPage(browser, baseURL);
  const res = await stranger.request.post("/api/manage/products", {
    headers: { Origin: new URL(baseURL!).origin, "Content-Type": "application/json" },
    data: { name: "x", priceCents: 1 },
  });
  expect(res.status()).toBe(401);
  await stranger.goto("/manage");
  await expect(stranger).toHaveURL(/\/manage\/signin$/);
});

test("buyers can't set prices or reach invoices without the link", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Price Guard");
  await addProduct(page, "Melon", "4");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  const melon = await productId(buyer, "Melon");
  const res = await buyer.request.post(`/api/s/${slug}/invoices`, {
    headers: { Origin: new URL(baseURL!).origin, "Content-Type": "application/json" },
    data: { lines: [{ productId: melon, qty: 3, priceCents: 1 }], totalCents: 1 },
  });
  expect(res.ok()).toBe(true);
  const { token } = (await res.json()) as { token: string };
  await buyer.goto(`/i/${token}`);
  await expect(buyer.getByTestId("invoice-total")).toHaveText("$12.00");
  expect((await buyer.goto(`/i/${"A".repeat(32)}`))?.status()).toBe(404);
  await expect(buyer.getByRole("heading", { name: /couldn't find that stand/i })).toBeVisible();
});

test("payment hosts outside the allowed list are refused (criterion 11)", async ({ page }) => {
  await startStand(page, "Host Test");
  await page.goto("/manage/payments");
  await page.getByLabel("Square payment link (card payments)").fill("https://evil.example.com/pay");
  await page.getByRole("button", { name: "Save payment options" }).click();
  await expect(page.getByText(/Use the https link Square gives you/)).toBeVisible();
});

test("new stands are limited per network", async ({ page }, info) => {
  await page.context().setExtraHTTPHeaders({
    "x-forwarded-for": `10.99.99.${info.project.name === "phone-390" ? 1 : 2}`,
  });
  const origin = "http://localhost:3300";
  for (let i = 0; i < 5; i++) {
    const r = await page.request.post("/api/stands", {
      headers: { Origin: origin, "Content-Type": "application/json" },
      data: { name: `Limit ${i}` },
    });
    expect(r.status()).toBe(200);
  }
  const sixth = await page.request.post("/api/stands", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { name: "Limit 6" },
  });
  expect(sixth.status()).toBe(429);
});
