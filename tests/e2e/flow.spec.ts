import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  addProduct,
  buyerPage,
  expectNoSidewaysScroll,
  productId,
  setVenmoAndCash,
  startStand,
} from "./helpers";

test("owner sets up, buyer scans and pays, owner checks it off (criteria 1, 3, 4, 5, 6)", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Sunny Acres");
  await addProduct(page, "Eggs (dozen)", "6");
  await addProduct(page, "Honey", "12");
  await setVenmoAndCash(page, "@sunny-acres");

  // Buyer on another phone: two label scans build one cart.
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByRole("heading", { name: "Sunny Acres" })).toBeVisible();
  const eggs = await productId(buyer, "Eggs (dozen)");
  const honey = await productId(buyer, "Honey");
  await buyer.goto(`/s/${slug}?i=${eggs}`);
  await expect(buyer.getByRole("status")).toHaveText("Added Eggs (dozen) to your cart");
  await buyer.goto(`/s/${slug}?i=${honey}`);
  await expect(buyer.getByRole("status")).toHaveText("Added Honey to your cart");
  await buyer.goto(`/s/${slug}?i=${eggs}`);
  await expect(buyer.getByRole("status")).toHaveText("Added Eggs (dozen) to your cart");
  await expect(buyer).toHaveURL(new RegExp(`/s/${slug}$`));
  await expect(buyer.getByTestId("cart-total")).toHaveText("$24.00");
  await expectNoSidewaysScroll(buyer);

  await buyer.getByRole("button", { name: "Pay $24.00" }).click();
  await expect(buyer.getByRole("dialog", { name: "How do you want to pay?" })).toBeVisible();
  const venmo = buyer.getByRole("link", { name: "Pay $24.00 with Venmo" });
  await expect(venmo).toBeVisible();
  const href = new URL((await venmo.getAttribute("href"))!);
  expect(href.origin + href.pathname).toBe("https://venmo.com/u/sunny-acres");
  expect(href.searchParams.get("amount")).toBe("24.00");
  expect(href.searchParams.get("note")).toBe("Honor Stand #1: 2 Eggs (dozen), 1 Honey");
  // Pick cash instead (no third-party navigation in tests).
  await buyer.getByRole("button", { name: "Pay $24.00 with Cash" }).click();
  await expect(buyer.getByRole("region", { name: "Finish paying" })).toContainText("#1");
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();
  await expect(buyer.getByTestId("receipt")).toContainText("Invoice #1 · $24.00 · Cash");
  await expect(buyer.getByTestId("receipt")).toContainText("You're all done. Enjoy!");
  await expectNoSidewaysScroll(buyer);

  // Owner: needs checking → Received; the day's log shows the items.
  await page.goto("/manage");
  const check = page.locator("section[aria-labelledby=check]");
  await expect(check.getByRole("article", { name: "Invoice 1" })).toContainText("Buyer says paid");
  await expect(page.getByTestId("sum-checked-out")).toHaveText("$24.00");
  await expect(page.getByTestId("sum-awaiting")).toHaveText("$24.00");
  await check.getByRole("button", { name: "Mark invoice 1 received" }).click();
  await expect(page.locator("section[aria-labelledby=check]")).toHaveCount(0);
  await expect(page.getByTestId("sum-received")).toHaveText("$24.00");
  await expect(page.getByTestId("day-invoices")).toContainText("2 × Eggs (dozen)");
  await expectNoSidewaysScroll(page);

  // CSV export matches.
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export this day (CSV)" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain(",received,cash,Eggs (dozen),2,6.00,12.00,24.00");
  expect(csv).toContain(",received,cash,Honey,1,12.00,12.00,24.00");
});

test("price changes are live and past invoices keep their price (criterion 2)", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Price Test");
  await addProduct(page, "Jam", "7");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Jam" }).click();
  await buyer.getByRole("button", { name: "Pay $7.00" }).click();
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();
  await expect(buyer.getByTestId("invoice-total")).toHaveText("$7.00");
  const invoiceUrl = buyer.url();

  await page.getByRole("button", { name: "Edit Jam" }).click();
  await page.getByRole("form", { name: "Edit Jam" }).getByLabel("Price").fill("8.50");
  await page.getByRole("form", { name: "Edit Jam" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("list", { name: "Products" })).toContainText("$8.50");

  await buyer.goto(`/s/${slug}`);
  await expect(buyer.locator("ul[aria-label='For sale']")).toContainText("$8.50");
  await buyer.goto(invoiceUrl);
  await expect(buyer.getByTestId("invoice-total")).toHaveText("$7.00");
});

test("stock drops at checkout, shows sold out, and comes back on cancel (criterion 7)", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Stock Test");
  await addProduct(page, "Pie", "15", "1");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Pie" }).click();
  await buyer.getByRole("button", { name: "Pay $15.00" }).click();
  await expect(buyer.getByRole("button", { name: "I left cash in the box" })).toBeVisible();
  await buyer.getByRole("button", { name: "Close" }).click();
  await buyer.reload();
  await expect(buyer.locator("ul[aria-label='For sale']")).toContainText("Marked sold out");
  await buyer.getByRole("button", { name: "Pay $15.00" }).click();
  await expect(buyer.getByRole("button", { name: /I changed my mind/ })).toBeVisible();
  await buyer.getByRole("button", { name: /I changed my mind/ }).click();
  await expect(buyer.getByRole("dialog")).toHaveCount(0);
  await buyer.reload();
  await expect(buyer.locator("ul[aria-label='For sale']")).not.toContainText("Marked sold out");
});

test("sign in on another device with the owner card", async ({ page, browser, baseURL }) => {
  const { credential } = await startStand(page, "Two Phones");
  const other = await buyerPage(browser, baseURL);
  await other.goto(`/manage/signin#k=${encodeURIComponent(credential)}`);
  await expect(other.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  const third = await buyerPage(browser, baseURL);
  await third.goto("/manage/signin");
  await third.getByLabel("Owner key").fill(credential + "x");
  await third.getByRole("button", { name: "Sign in" }).click();
  await expect(third.getByText(/doesn't match a stand/)).toBeVisible();
});
