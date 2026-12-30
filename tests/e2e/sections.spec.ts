import { expect, test } from "@playwright/test";
import { addProduct, buyerPage, expectNoSidewaysScroll, startStand } from "./helpers";

async function stockStand(page: import("@playwright/test").Page) {
  const { slug } = await startStand(page, "Section Farm");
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
  return slug;
}

test("buyer opens and closes a section, adds to cart, and keeps the pay bar", async ({
  page,
  browser,
  baseURL,
}) => {
  const slug = await stockStand(page);
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByTestId("stand-sections")).toBeVisible();
  await expect(buyer.getByRole("link", { name: "Eggs, 1 item" })).toBeVisible();
  await expect(buyer.getByRole("link", { name: "Meats, 1 item" })).toBeVisible();
  await expectNoSidewaysScroll(buyer);

  await buyer.getByRole("link", { name: "Eggs, 1 item" }).focus();
  await expect(buyer.getByRole("link", { name: "Eggs, 1 item" })).toBeFocused();
  await buyer.keyboard.press("Enter");
  await expect(buyer).toHaveURL(new RegExp(`/s/${slug}\\?section=eggs`));
  await expect(buyer.getByTestId("section-heading")).toHaveText("Eggs");
  await expect(buyer.getByTestId("section-heading")).toBeFocused();
  await buyer.getByRole("button", { name: "Add Eggs" }).click();
  await expect(buyer.getByTestId("cart-total")).toHaveText("$6.00");
  await expect(buyer.getByTestId("pay-bar")).toBeVisible();

  await buyer.getByRole("link", { name: "Back to the stand" }).click();
  await expect(buyer.getByTestId("stand-sections")).toBeVisible();
  await expect(buyer.getByTestId("cart-total")).toHaveText("$6.00");
  await expect(buyer.getByTestId("pay-bar")).toBeVisible();

  await buyer.goto(`/s/${slug}?section=meats`);
  await expect(buyer.getByText("Steak")).toBeVisible();
  await expect(buyer.getByText(/processing, inspection, licensing/)).toBeVisible();
});

test("tiny stands skip the section step and show items directly", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Tiny Farm");
  await addProduct(page, "Eggs", "6");
  await addProduct(page, "Honey", "12");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByTestId("stand-sections")).toHaveCount(0);
  await expect(buyer.getByTestId("for-sale")).toBeVisible();
  await expect(buyer.getByRole("button", { name: "Add Eggs" })).toBeVisible();
  await buyer.getByRole("button", { name: "Add Eggs" }).click();
  await expect(buyer.getByTestId("pay-bar")).toBeVisible();
});

test("demo pay preview never creates an invoice", async ({ page, baseURL }) => {
  await page.goto("/s/sunny-acres?section=eggs");
  await page.getByRole("button", { name: "Add Eggs (dozen)" }).click();
  await page.getByRole("button", { name: "Pay $6.00" }).click();
  await expect(page.getByTestId("demo-pay-preview")).toContainText("Demo, no charge");
  const origin = new URL(baseURL!).origin;
  const inv = await page.request.post("/api/s/sunny-acres/invoices", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { lines: [{ productId: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e11", qty: 1 }] },
  });
  expect(inv.status()).toBe(403);
});
