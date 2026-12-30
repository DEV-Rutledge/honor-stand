import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  addProduct,
  buyerPage,
  expectNoSidewaysScroll,
  setVenmoAndCash,
  startStand,
} from "./helpers";

async function connectStripe(page: import("@playwright/test").Page) {
  await page.goto("/manage/payments");
  await page.getByRole("button", { name: "Connect Stripe" }).click();
  await expect(page.getByRole("heading", { name: "Test Stripe onboarding" })).toBeVisible();
  await page.getByRole("button", { name: "Complete test onboarding" }).click();
  await expect(page.getByText(/Card payments are on/)).toBeVisible();
}

test("owner starts a test sale in one tap and it never becomes a real invoice", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Test Sale Farm");
  await addProduct(page, "Eggs (dozen)", "6", "10");
  await setVenmoAndCash(page, "testsale");

  await page.goto("/manage");
  await expect(page.getByRole("link", { name: "Try a test sale" })).toBeVisible();
  await page.getByRole("link", { name: "Try a test sale" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}/test$`));
  await expect(page.getByRole("status")).toContainText("Test sale, no charge");
  await expectNoSidewaysScroll(page);

  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() !== "GET" && req.method() !== "HEAD") writes.push(`${req.method()} ${req.url()}`);
  });

  await page.getByRole("button", { name: "Add Eggs (dozen)" }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("$6.00");
  await page.getByRole("button", { name: "Pay $6.00" }).click();
  const preview = page.getByTestId("test-pay-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("Test sale, no charge");
  await page.getByRole("button", { name: "Pay $6.00 with Cash" }).click();
  await expect(page.getByRole("region", { name: "Finish paying" })).toContainText("TEST");
  await expect(page.getByRole("region", { name: "Finish paying" })).toContainText(
    "Test sale, no charge",
  );
  await page.getByRole("button", { name: "Finish test sale" }).click();
  await expect(page.getByTestId("test-sale-done")).toContainText("Nothing was saved");
  expect(writes.filter((w) => /\/api\/s\/|\/api\/i\/|stripe|mock-stripe/.test(w))).toEqual([]);

  await page.getByTestId("test-sale-done").getByRole("link", { name: "Back to sales" }).click();
  await expect(page.getByTestId("tally-expected")).toHaveText("$0.00");
  await expect(page.getByTestId("tally-received")).toHaveText("$0.00");
  await expect(page.getByTestId("tally-short")).toHaveText("$0.00");
  await expect(page.getByText("No sales yet today")).toBeVisible();
  await expect(page.getByTestId("day-invoices")).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export this day (CSV)" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).not.toContain("Eggs");

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Eggs (dozen)" }).click();
  await buyer.getByRole("button", { name: "Pay $6.00" }).click();
  await buyer.getByRole("button", { name: "Pay $6.00 with Cash" }).click();
  await expect(buyer.getByRole("region", { name: "Finish paying" })).toContainText("#1");
});

test("test sale keeps the section cart and viewport pay bar", async ({ page }) => {
  const { slug } = await startStand(page, "Section Test Farm");
  const items: [string, string, string][] = [
    ["Steak", "14", "meats"],
    ["Milk", "5", "dairy"],
    ["Eggs", "6", "eggs"],
    ["Carrots", "3", "produce"],
    ["Bread", "7", "baked"],
    ["Honey", "12", "other"],
    ["Jam", "8", "other"],
  ];
  for (const [name, price, category] of items) {
    const form = page.getByRole("form", { name: "Add a product" });
    await form.getByLabel("Name").fill(name);
    await form.getByLabel("Price").fill(price);
    await form.getByLabel("Section").selectOption(category);
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(page.getByRole("list", { name: "Products" })).toContainText(name);
  }

  await page.goto(`/s/${slug}/test`);
  await expect(page.getByTestId("stand-sections")).toBeVisible();
  await expect(page.getByTestId("pay-bar")).toBeVisible();
  await page.getByRole("link", { name: "Eggs, 1 item" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}/test\\?section=eggs`));
  await page.getByRole("button", { name: "Add Eggs" }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("$6.00");
  await page.getByRole("link", { name: "Back to the stand" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}/test$`));
  await expect(page.getByTestId("stand-sections")).toBeVisible();
  await expect(page.getByTestId("cart-total")).toHaveText("$6.00");
  await expect(page.getByTestId("pay-bar")).toBeVisible();
  await page.getByRole("button", { name: "Pay $6.00" }).click();
  await expect(page.getByTestId("test-pay-preview")).toContainText("Test sale, no charge");
});

test("card test sale shows a static preview and never opens Stripe Checkout", async ({
  page,
}) => {
  const { slug } = await startStand(page, "Card Test Farm");
  await addProduct(page, "Eggs", "6");
  await connectStripe(page);

  await page.goto(`/s/${slug}/test`);
  await page.getByRole("button", { name: "Add Eggs" }).click();
  await page.getByRole("button", { name: "Pay $6.00" }).click();
  const preview = page.getByTestId("test-pay-preview");
  await expect(preview.getByRole("button", { name: "Card" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Apple Pay / Google Pay" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Link" })).toBeVisible();
  await preview.getByRole("button", { name: "Card" }).click();
  await expect(preview.getByRole("status")).toContainText("Stripe Checkout is not started");
  await expect(page.getByRole("heading", { name: "Test Stripe Checkout" })).toHaveCount(0);
  await preview.getByRole("button", { name: "Pay $6.00 with Cash" }).click();
  await page.getByRole("button", { name: "Finish test sale" }).click();
  await expect(page.getByTestId("test-sale-done")).toBeVisible();

  await page.goto("/manage");
  await expect(page.getByTestId("tally-expected")).toHaveText("$0.00");
  await expect(page.getByText("No sales yet today")).toBeVisible();
});

test("test sale page is owner-only and setup can start it", async ({ page, browser, baseURL }) => {
  const { slug } = await startStand(page, "Setup Test Farm");
  await addProduct(page, "Jam", "7");
  await page.goto("/manage/setup");
  await expect(page.getByRole("heading", { name: "Make it yours (optional)" })).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "Choose how buyers pay you" })).toBeVisible();
  await page.getByRole("button", { name: "Cash only for now" }).click();
  await expect(page.getByRole("heading", { name: "Print your QR sign" })).toBeVisible();
  await page.getByRole("button", { name: "I'll print later" }).click();
  await expect(page.getByRole("heading", { name: "Your stand is ready." })).toBeVisible();
  await page.getByRole("link", { name: "Try a test sale" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}/test$`));
  await expect(page.getByRole("status")).toContainText("Test sale, no charge");

  const stranger = await buyerPage(browser, baseURL);
  await stranger.goto(`/s/${slug}/test`);
  await expect(stranger).toHaveURL(/\/manage\/signin/);
});
