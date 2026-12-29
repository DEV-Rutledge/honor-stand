import { expect, test } from "@playwright/test";
import { startStand } from "./helpers";

test("owner app uses the farm-stand theme and buyer pages stay unchanged", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  await expect(page.locator(".band-dark").first()).toBeVisible();
  await expect(page.locator("[data-owner-theme='farm']")).toHaveCount(0);

  await page.goto("/manage/signin");
  await expect(page.locator("[data-owner-theme='farm']")).toBeVisible();
  await expect(page.locator(".owner-header")).toBeVisible();
  await expect(page.locator(".prism-rule")).toHaveCount(0);

  const { slug } = await startStand(page, "Farm Chrome Stand");
  for (const path of ["/manage", "/manage/setup", "/manage/branding", "/manage/payments"] as const) {
    await page.goto(path);
    await expect(page.locator("[data-owner-theme='farm']")).toBeVisible();
    await expect(page.locator(".owner-header")).toBeVisible();
    await expect(page.locator(".prism-rule")).toHaveCount(0);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(244, 242, 247)");
    await expect(page.locator("[data-owner-theme='farm']")).toHaveCSS(
      "background-color",
      "rgb(246, 240, 225)",
    );
  }

  await expect(page.getByTestId("owner-accent")).toHaveCSS("background-color", "rgb(178, 58, 42)");

  const buyer = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.locator(".band-dark")).toBeVisible();
  await expect(buyer.locator("[data-owner-theme='farm']")).toHaveCount(0);
  await expect(buyer.getByTestId("powered-by")).toBeVisible();
  await buyer.close();
});
