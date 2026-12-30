import { expect, test } from "@playwright/test";
import { addProduct, asNewDevice, buyerPage, startStand } from "./helpers";

test("new farmer can skip through setup and resume later", async ({ page }) => {
  await asNewDevice(page);
  await page.goto("/start");
  await page.getByLabel("Stand name").fill("Setup Farm");
  await page.getByRole("button", { name: "Start my stand" }).click();
  await page.getByLabel("I saved my owner card").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/Step 1 of 4/)).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.getByRole("button", { name: "Eggs" }).click();
  await expect(page.getByRole("status")).toContainText("Eggs");
  await page.getByRole("form", { name: "Add a product" }).getByLabel("Price").fill("6");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("list", { name: "Products" })).toContainText("Eggs");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Make it yours (optional)" })).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "Choose how buyers pay you" })).toBeVisible();
  await expect(page.getByText("your own Stripe account", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cash only for now" }).click();
  await expect(page.getByRole("heading", { name: "Print your QR sign" })).toBeVisible();
  await page.getByRole("button", { name: "I'll print later" }).click();
  await expect(page.getByRole("heading", { name: "Your stand is ready." })).toBeVisible();
  await page.goto("/manage");
  await page.goto("/manage/setup");
  await expect(page.getByRole("heading", { name: "Your stand is ready." })).toBeVisible();
});

test("demo stand is public, read-only, and refuses card checkout", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/s/demo");
  await expect(page).toHaveURL(/\/s\/sunny-acres$/);
  await expect(page.getByRole("heading", { name: "Sunny Acres Farm Stand" })).toBeVisible();
  await expect(page.getByText("Fresh from our farm")).toBeVisible();
  await expect(page.locator(".band-dark")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Demo stand");
  await expect(page.getByRole("link", { name: "Eggs, 1 item" })).toBeVisible();
  await page.getByRole("link", { name: "Eggs, 1 item" }).click();
  await expect(page.getByText("Eggs (dozen)")).toBeVisible();
  await page.getByRole("button", { name: "Add Eggs (dozen)" }).click();
  await expect(page.getByRole("button", { name: "Pay $6.00" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I'll pay another way" })).toHaveCount(0);
  await page.getByRole("button", { name: "Pay $6.00" }).click();
  await expect(page.getByTestId("demo-pay-preview")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Demo, no charge" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Card" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Apple Pay / Google Pay" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cash" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Venmo" })).toBeVisible();

  const origin = new URL(baseURL!).origin;
  const eggs = await page.request.get("/s/sunny-acres");
  expect(eggs.ok()).toBe(true);
  const pay = await page.request.post("/api/s/sunny-acres/pay", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { lines: [{ productId: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e11", qty: 1 }] },
  });
  expect(pay.status()).toBe(403);

  const manage = await page.request.post("/api/manage/products", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { name: "Nope", priceCents: 1 },
  });
  expect(manage.status()).toBe(401);

  const other = await buyerPage(browser, baseURL);
  await other.goto("/s/does-not-exist-stand");
  await expect(other.getByRole("heading", { name: /couldn't find that stand/i })).toBeVisible();
});

test("last stand item stays fully visible above the pay bar on first load", async ({ page }) => {
  await page.goto("/s/sunny-acres");
  await expect(page.getByTestId("pay-bar")).toBeVisible();
  const tiles = page.getByTestId("stand-sections").locator("li");
  await expect(tiles.first()).toBeVisible();
  const barBox = await page.getByTestId("pay-bar").boundingBox();
  expect(barBox).toBeTruthy();
  const viewport = page.viewportSize()!;
  const count = await tiles.count();
  let sawVisible = false;
  for (let i = 0; i < count; i++) {
    const box = await tiles.nth(i).boundingBox();
    if (!box) continue;
    const onFirstScreen = box.y < viewport.height && box.y + box.height > 0;
    if (!onFirstScreen) continue;
    sawVisible = true;
    expect(box.y + box.height).toBeLessThanOrEqual(barBox!.y + 0.5);
  }
  expect(sawVisible).toBe(true);

  const last = tiles.last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  const lastBox = await last.boundingBox();
  const barAfter = await page.getByTestId("pay-bar").boundingBox();
  expect(lastBox).toBeTruthy();
  expect(barAfter).toBeTruthy();
  expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(barAfter!.y + 0.5);
});

test("card-ready cash path uses the sheet", async ({ page, browser, baseURL }) => {
  const { slug } = await startStand(page, "Sheet Stand");
  await addProduct(page, "Eggs", "6");
  await page.goto("/manage/payments");
  await page.getByRole("button", { name: "Connect Stripe" }).click();
  await page.getByRole("button", { name: "Complete test onboarding" }).click();
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Eggs" }).click();
  await buyer.getByRole("button", { name: "I'll pay another way" }).click();
  await expect(buyer.getByRole("dialog")).toBeVisible();
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();
  await expect(buyer.getByTestId("receipt")).toContainText("You're all done. Enjoy!");
  await expect(buyer.getByRole("link", { name: "Back to the stand" })).toBeVisible();
});
