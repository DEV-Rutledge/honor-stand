import { expect, test } from "@playwright/test";
import { addProduct, buyerPage, expectNoSidewaysScroll, startStand } from "./helpers";

async function connectStripe(page: import("@playwright/test").Page) {
  await page.goto("/manage/payments");
  await page.getByRole("button", { name: "Connect Stripe" }).click();
  await expect(page.getByRole("heading", { name: "Test Stripe onboarding" })).toBeVisible();
  await page.getByRole("button", { name: "Complete test onboarding" }).click();
  await expect(page.getByText(/Card payments are on/)).toBeVisible();
}

test("owner connects Stripe and a buyer pays by card in one step", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Card Stand");
  await addProduct(page, "Eggs", "6");
  await connectStripe(page);

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Eggs" }).click();
  await expect(buyer.getByRole("button", { name: "Pay $6.00" })).toBeVisible();
  await expectNoSidewaysScroll(buyer);
  await buyer.getByRole("button", { name: "Pay $6.00" }).click();
  await expect(buyer.getByRole("heading", { name: "Test Stripe Checkout" })).toBeVisible();
  await buyer.getByRole("button", { name: "Pay with test card" }).click();
  await expect(buyer.getByTestId("receipt")).toContainText("Paid by card");
  await expectNoSidewaysScroll(buyer);

  await page.goto("/manage");
  await expect(page.getByTestId("tally-expected")).toHaveText("$6.00");
  await expect(page.getByTestId("tally-received")).toHaveText("$6.00");
  await expect(page.getByTestId("tally-short")).toHaveText("$0.00");
  await expect(page.getByTestId("day-invoices")).toContainText("confirmed by card");
});

test("another stand cannot disconnect this Stripe connection", async ({
  page,
  browser,
  baseURL,
}) => {
  await startStand(page, "Owner A");
  await connectStripe(page);
  const other = await buyerPage(browser, baseURL);
  await startStand(other, "Owner B");
  const origin = new URL(baseURL!).origin;
  const res = await other.request.post("/api/manage/stripe", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { action: "disconnect" },
  });
  expect(res.ok()).toBe(true);
  await page.goto("/manage/payments");
  await expect(page.getByText(/Card payments are on/)).toBeVisible();
});

test("a stand without Stripe still checks out the v1 way", async ({ page, browser, baseURL }) => {
  const { slug } = await startStand(page, "Cash Only");
  await addProduct(page, "Jam", "7");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Jam" }).click();
  await expect(buyer.getByRole("button", { name: "Pay $7.00" })).toBeVisible();
  await buyer.getByRole("button", { name: "Pay $7.00" }).click();
  await expect(buyer.getByRole("button", { name: "I left cash in the box" })).toBeVisible();
});

test("totals under $0.50 do not offer card", async ({ page, browser, baseURL }) => {
  const { slug } = await startStand(page, "Small Total");
  await addProduct(page, "Sticker", "0.25");
  await connectStripe(page);
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Sticker" }).click();
  await expect(buyer.getByRole("button", { name: "Pay $0.25" })).toBeVisible();
  await expect(buyer.getByRole("button", { name: "I'll pay another way" })).toHaveCount(0);
});
