import { expect, test } from "@playwright/test";
import { addProduct, asNewDevice, buyerPage, setVenmoAndCash, startStand } from "./helpers";

const PX = 96;
const MM_PX = PX / 25.4;

test("Sign & QR kit prints each piece and leaves the old sign wording alone", async ({ page }) => {
  const { slug } = await startStand(page, "Kit Farm");
  await addProduct(page, "Eggs (dozen)", "6");
  await addProduct(page, "Honey", "12");
  await setVenmoAndCash(page, "kitfarm");

  await page.goto("/manage/print?tab=sign");
  await expect(page.locator("[data-sign]")).toContainText("Scan to shop & pay");
  await expect(page.locator("[data-sign]")).not.toContainText("Scan, pick, pay");

  await page.goto("/manage/print?tab=kit");
  await expect(page.getByRole("link", { name: "Sign & QR kit" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("radio", { name: "Full sign" })).toBeChecked();
  const preview = page.getByRole("region", { name: "Print preview" });
  await expect(preview.locator("[data-kit-sign]")).toContainText("Scan, pick, pay");
  await expect(preview.locator("[data-kit-sign]")).toContainText("Scan");
  await expect(preview.locator("[data-kit-steps]")).toBeVisible();
  await expect(preview.locator("[data-kit-sign]")).toContainText("Pay directly: Venmo @kitfarm · Cash");
  await expect(preview.locator("[data-kit-mascot]")).toHaveCount(0);
  await expect(preview.locator("[data-kit-url]")).toContainText(`/s/${slug}`);
  await expect(preview.locator("[data-kit-url]")).not.toContainText("src=");

  await expect(preview.locator("[data-kit-qr]").first()).toHaveAttribute("data-qr-in", /3\.[0-9]+|3/);
  await page.emulateMedia({ media: "print" });
  const qrBox = (await preview.locator("[data-kit-qr]").first().boundingBox())!;
  expect(qrBox.width).toBeGreaterThanOrEqual(3 * PX - MM_PX);
  await page.emulateMedia({ media: "screen" });

  await page.getByLabel("QR code opens").selectOption("today");
  await expect(preview.locator("[data-kit-url]")).toContainText(`/s/${slug}/today`);
  await page.getByLabel("Show how to pay directly (Venmo @name, Cash App $tag…)").uncheck();
  await expect(preview.locator("[data-kit-sign]")).not.toContainText("Pay directly:");
  await page.getByLabel("Show the small mascot on signs").check();
  await expect(preview.locator("[data-kit-mascot]")).toHaveCount(1);

  await page.getByRole("button", { name: "Save kit" }).click();
  await expect(page.getByText("Kit saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("QR code opens")).toHaveValue("today");

  await page.getByRole("radio", { name: "Half-sheet" }).check();
  await expect(preview.locator("[data-kit-half]")).toHaveCount(2);
  await expect(preview.locator("[data-cut-line]")).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  const halfPage = (await page.locator("[data-page]").boundingBox())!;
  expect(Math.abs(halfPage.width - 8.5 * PX)).toBeLessThan(MM_PX);
  expect(Math.abs(halfPage.height - 11 * PX)).toBeLessThan(MM_PX);
  await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await page.getByRole("radio", { name: "QR stickers" }).check();
  await expect(page.getByLabel("Sticker sheet")).toHaveValue("avery-94102");
  await expect(preview.locator("[data-kit-sticker]")).toHaveCount(12);
  await page.getByLabel("Sticker sheet").selectOption("avery-22807");
  await expect(preview.locator("[data-kit-sticker]").first()).not.toContainText("Scan to shop");
  await expect(preview.locator("[data-kit-sticker]").first().locator("[data-kit-qr]")).toBeVisible();
  await page.getByLabel("Sticker sheet").selectOption("avery-5164");
  await expect(preview.locator("[data-kit-sticker]").first()).toContainText("Scan, pick, pay");

  await page.getByRole("radio", { name: "Price cards" }).check();
  await expect(preview.locator("[data-price-card]")).toHaveCount(2);
  await expect(preview.locator("[data-price-card]").first()).toContainText("Eggs (dozen)");
  await expect(preview.locator("[data-price-card]").first()).toContainText("$6.00");
  await expect(page.getByText(/Printed prices go stale/)).toBeVisible();
  await expect(page.getByRole("radio", { name: /category/i })).toHaveCount(0);

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("header")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
});

test("setup step 4 links to the kit and printing marks the step done", async ({ page }) => {
  await asNewDevice(page);
  await page.goto("/start");
  await page.getByLabel("Stand name").fill("Setup Kit Farm");
  await page.getByRole("button", { name: "Start my stand" }).click();
  await page.getByLabel("I saved my owner card").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Eggs" }).click();
  await page.getByRole("form", { name: "Add a product" }).getByLabel("Price").fill("6");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("button", { name: "Cash only for now" }).click();
  await expect(page.getByRole("heading", { name: "Print your QR sign" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Print the full sign & QR kit" })).toHaveAttribute(
    "href",
    "/manage/print?tab=kit",
  );
  await page.getByRole("link", { name: "Print the full sign & QR kit" }).click();
  await expect(page).toHaveURL(/tab=kit/);
  const printed = page.waitForResponse(
    (res) => res.url().includes("/api/manage/setup") && res.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await printed;
  await page.goto("/manage/setup");
  await expect(page.getByText("QR sign printed")).toBeVisible();
});

test("demo kit is public and read-only; other slugs 404", async ({ page, browser, baseURL }) => {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() !== "GET" && req.method() !== "HEAD") writes.push(`${req.method()} ${req.url()}`);
  });
  const thirdParty: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") thirdParty.push(req.url());
  });

  await page.goto("/s/sunny-acres/kit");
  await expect(page.getByRole("status")).toContainText("Demo stand. Nothing here is for sale");
  await expect(page.getByRole("heading", { name: "Sign & QR kit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save kit" })).toHaveCount(0);
  await expect(page.locator("[data-kit-sign]")).toContainText("Sunny Acres Farm Stand");
  await expect(page.locator("[data-kit-sign]")).toContainText("Scan, pick, pay");
  await expect(page.locator("[data-kit-sign]")).toContainText("Cash");
  await page.getByRole("radio", { name: "Price cards" }).check();
  await expect(page.locator("[data-price-card]").first()).toContainText("Eggs (dozen)");
  await page.getByRole("radio", { name: "One category per card" }).check();
  await expect(page.locator("[data-category-card]").first()).toContainText("Meats");
  await expect(page.locator("[data-category-card]").first()).toContainText("Ground beef");
  expect(writes).toEqual([]);
  expect(thirdParty).toEqual([]);

  await page.goto("/s/demo/kit");
  await expect(page).toHaveURL(/\/s\/sunny-acres\/kit$/);

  const other = await buyerPage(browser, baseURL);
  const { slug } = await startStand(page, "Real Farm");
  await other.goto(`/s/${slug}/kit`);
  await expect(other.getByRole("heading", { name: /couldn't find that stand/i })).toBeVisible();
});
