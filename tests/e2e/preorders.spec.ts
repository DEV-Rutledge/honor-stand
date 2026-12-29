import { expect, test } from "@playwright/test";
import { addProduct, buyerPage, expectNoSidewaysScroll, startStand } from "./helpers";

async function connectStripe(page: import("@playwright/test").Page) {
  await page.goto("/manage/payments");
  await page.getByRole("button", { name: "Connect Stripe" }).click();
  await expect(page.getByRole("heading", { name: "Test Stripe onboarding" })).toBeVisible();
  await page.getByRole("button", { name: "Complete test onboarding" }).click();
  await expect(page.getByText(/Card payments are on/)).toBeVisible();
}

async function enableStand(page: import("@playwright/test").Page, baseURL: string | undefined) {
  const res = await page.request.post("/api/e2e/preorders", {
    headers: { Origin: new URL(baseURL!).origin, "Content-Type": "application/json" },
    data: {},
  });
  expect(res.ok()).toBe(true);
}

test("flag on but stand locked hides preorders from buyers and shows coming soon to the owner", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Locked Farm");
  await addProduct(page, "Eggs", "6");
  await page.goto("/manage");
  await expect(page.getByRole("link", { name: "Preorders" })).toBeVisible();
  await page.getByRole("link", { name: "Preorders" }).click();
  await expect(page.getByText(/coming soon/i)).toBeVisible();
  await expect(page.getByText(/\$\d/)).toHaveCount(0);

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByRole("link", { name: "Preorder" })).toHaveCount(0);
  const missing = await buyer.goto(`/s/${slug}/preorder`);
  expect(missing?.status()).toBe(404);
});

test("owner sets a preorder item, buyer pays ahead, owner sees the pickup list", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Preorder Farm");
  await addProduct(page, "Eggs", "6");
  await connectStripe(page);
  await enableStand(page, baseURL);

  await page.goto("/manage/preorders");
  await expect(page.getByRole("heading", { name: "Preorders" })).toBeVisible();
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const win = page.getByRole("form", { name: "Add a pickup window" });
  await win.getByLabel("Date").fill(tomorrow);
  await win.getByLabel("Starts").fill("09:00");
  await win.getByLabel("Ends").fill("11:00");
  await win.getByLabel("How many orders").fill("4");
  await win.getByRole("button", { name: "Add window" }).click();
  await expect(page.getByText("At the stand")).toBeVisible();

  const item = page.getByRole("form", { name: "Add a preorder item" });
  await item.getByLabel("Name").fill("Eggs, dozen");
  await item.getByLabel("Price or deposit per unit").fill("6");
  await item.getByLabel("How many offered").fill("6");
  await item.getByRole("button", { name: "Add preorder item" }).click();
  await expect(page.getByRole("list", { name: "Preorder items" })).toContainText("Eggs, dozen");

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("link", { name: "Preorder" }).click();
  await expectNoSidewaysScroll(buyer);
  await buyer.getByRole("button", { name: /Eggs, dozen/ }).click();
  await buyer.getByLabel("Your name").fill("Pat");
  await buyer.getByLabel("Email").fill("pat@example.test");
  await buyer.getByRole("button", { name: "Pay $6.00" }).click();
  await expect(buyer.getByRole("heading", { name: "Test Stripe Checkout" })).toBeVisible();
  await buyer.getByRole("button", { name: "Pay with test card" }).click();
  await expect(buyer.getByTestId("preorder-confirm")).toContainText("You're reserved");
  await expect(buyer.getByTestId("pickup-code")).toBeVisible();
  await expectNoSidewaysScroll(buyer);
  const code = (await buyer.getByTestId("pickup-code").textContent())!.trim();

  await page.goto("/manage/preorders");
  await expect(page.getByTestId("preorder-orders")).toContainText("Pat");
  await expect(page.getByTestId("preorder-orders")).toContainText(code);
  await page.getByLabel("Pickup code").fill(code);
  await page.getByRole("button", { name: "Mark picked up" }).click();
  await expect(page.getByTestId("preorder-orders")).toContainText("picked_up");
});

test("demo stand stays closed to preorders", async ({ page }) => {
  await page.goto("/s/sunny-acres");
  await expect(page.getByRole("link", { name: "Preorder" })).toHaveCount(0);
  const res = await page.goto("/s/sunny-acres/preorder");
  expect(res?.status()).toBe(404);
});
