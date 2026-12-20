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
  await buyer.getByRole("button", { name: "I paid with Venmo" }).click();
  await expect(buyer.getByTestId("receipt")).toBeVisible();
  await shot(buyer, "buyer-receipt", w);

  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Strawberry jam" }).click();
  await buyer.getByRole("button", { name: "Check out" }).click();
  await expect(buyer.getByTestId("invoice-number")).toBeVisible();

  await page.goto("/manage");
  await shot(page, "owner-sales", w);
  await page.goto("/manage/print");
  await shot(page, "print-labels-5160", w);
  await page.getByLabel("Label sheet").selectOption("avery-22807");
  await shot(page, "print-labels-round", w);
  await page.goto("/manage/print?tab=sign");
  await page.getByLabel("Tagline (optional)").fill("Fresh eggs, honey and flowers");
  await page.getByLabel("Colors").selectOption("forest");
  await shot(page, "print-sign", w);
  await page.getByLabel("Size").selectOption("tent");
  await shot(page, "print-sign-tent", w);
});
