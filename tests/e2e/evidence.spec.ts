import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { addProduct, buyerPage, productId, setVenmoAndCash, startStand } from "./helpers";

// Screenshots for the PR. Only with EVIDENCE=1.
test.skip(!process.env.EVIDENCE, "evidence run only");
const dir = path.join(__dirname, "..", "..", ".factory", "evidence");
const shot = (page: Page, name: string, w: string, full = true) =>
  page.screenshot({ path: path.join(dir, `${name}-${w}.png`), fullPage: full });

test("evidence", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(120_000);
  const w = info.project.name === "phone-390" ? "390" : "1280";
  await page.goto("/");
  await shot(page, "home", w);
  const { slug } = await startStand(page, "Sunny Acres Farm Stand");
  for (const [n, p, s] of [
    ["Eggs (dozen)", "6", "24"],
    ["Wildflower honey", "12", undefined],
    ["Strawberry jam", "7", undefined],
    ["Zinnia bouquet", "10", "8"],
  ] as const) {
    await addProduct(page, n, p, s);
  }
  await shot(page, "owner-products", w);
  await setVenmoAndCash(page, "sunny-acres");
  await shot(page, "owner-payments", w);
  await page.goto("/manage/branding");
  await page.getByLabel("Tagline (optional)").fill("Fresh eggs, honey and flowers");
  await page.getByRole("button", { name: "Stand green" }).click();
  await page.getByRole("button", { name: "Save branding" }).click();
  await expect(page.getByText("Branding saved.")).toBeVisible();
  await shot(page, "owner-branding", w);

  const buyer = await buyerPage(browser, baseURL);
  await buyer.setViewportSize(info.project.use.viewport!);
  await buyer.goto(`/s/${slug}`);
  const eggs = await productId(buyer, "Eggs (dozen)");
  await buyer.goto(`/s/${slug}?i=${eggs}`);
  await buyer.getByRole("button", { name: "Add Wildflower honey" }).click();
  await shot(buyer, "buyer-stand", w, false);
  await buyer.getByRole("button", { name: "Check out" }).click();
  await expect(buyer.getByTestId("invoice-number")).toBeVisible();
  // Keep the test on this site: point the Venmo button at "#" before tapping it.
  await buyer.getByRole("link", { name: /with Venmo/ }).evaluate((a) => {
    a.setAttribute("href", "#");
    a.removeAttribute("target");
  });
  await buyer.getByRole("link", { name: /with Venmo/ }).click();
  await shot(buyer, "buyer-invoice", w);
  await buyer.getByRole("button", { name: "I paid by Venmo" }).click();
  await expect(buyer.getByTestId("receipt")).toBeVisible();
  await shot(buyer, "buyer-receipt", w);

  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Strawberry jam" }).click();
  await buyer.getByRole("button", { name: "Check out" }).click();
  await expect(buyer.getByTestId("invoice-number")).toBeVisible();

  await page.goto("/manage");
  await shot(page, "owner-sales", w);
  await shot(page, "owner-tally", w);
  await page.goto("/manage/print");
  await shot(page, "print-labels-5160", w);
  await page.getByLabel("Label sheet").selectOption("avery-22807");
  await shot(page, "print-labels-round", w);
  await page.goto("/manage/print?tab=sign");
  await shot(page, "print-sign", w);
  await page.getByLabel("Size").selectOption("tent");
  await shot(page, "print-sign-tent", w);
});

test("evidence pay at the stand", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(120_000);
  const w = info.project.name === "phone-390" ? "390" : "1280";
  const { slug } = await startStand(page, "Sunny Acres Farm Stand");
  await addProduct(page, "Eggs (dozen)", "6");
  await addProduct(page, "Wildflower honey", "12");
  await page.goto("/manage/payments");
  await page.getByRole("button", { name: "Connect Stripe" }).click();
  await page.getByRole("button", { name: "Complete test onboarding" }).click();
  await expect(page.getByText(/Card payments are on/)).toBeVisible();
  await shot(page, "owner-payments-stripe", w);

  const buyer = await buyerPage(browser, baseURL);
  await buyer.setViewportSize(info.project.use.viewport!);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Eggs (dozen)" }).click();
  await buyer.getByRole("button", { name: "Add Wildflower honey" }).click();
  await expect(buyer.getByRole("button", { name: "Pay $18.00" })).toBeVisible();
  await shot(buyer, "buyer-pay", w, false);
  await buyer.getByRole("button", { name: "Pay $18.00" }).click();
  await buyer.getByRole("button", { name: "Pay with test card" }).click();
  await expect(buyer.getByTestId("receipt")).toBeVisible();

  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Eggs (dozen)" }).click();
  await buyer.getByRole("button", { name: "I'll pay another way" }).click();
  await buyer.getByRole("button", { name: "Pay $6.00 with Cash" }).click();
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();

  await page.goto("/manage");
  await expect(page.getByTestId("daily-tally")).toBeVisible();
  await shot(page, "owner-daily-tally", w);
});
