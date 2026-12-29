import { expect, test } from "@playwright/test";
import { addProduct, asNewDevice, buyerPage, setVenmoAndCash, startStand } from "./helpers";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("branding tab requires the owner session", async ({ page, browser, baseURL }) => {
  await startStand(page, "Gate Stand");
  const stranger = await buyerPage(browser, baseURL);
  await stranger.goto("/manage/branding");
  await expect(stranger).toHaveURL(/\/manage\/signin$/);
  const res = await stranger.request.put("/api/manage/branding", {
    headers: { Origin: new URL(baseURL!).origin, "Content-Type": "application/json" },
    data: { name: "Nope" },
  });
  expect(res.status()).toBe(401);
});

test("after creating a stand the owner can make it theirs or go to products", async ({ page }) => {
  await asNewDevice(page);
  await page.goto("/start");
  await page.getByLabel("Stand name").fill("Optional Brand");
  await page.getByRole("button", { name: "Start my stand" }).click();
  await page.getByLabel("I saved my owner card").check();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Make it yours (optional)" })).toBeEnabled();
});

test("saved branding shows on the buyer page, receipt, tally and sign", async ({
  page,
  browser,
  baseURL,
}) => {
  const { slug } = await startStand(page, "Willow Creek Stand");
  await addProduct(page, "Eggs", "6");
  await setVenmoAndCash(page, "willow-creek");

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByText("Add what you took, then check out.")).toBeVisible();
  await expect(buyer.locator(".band-dark")).toBeVisible();
  await expect(page.locator("[data-owner-theme='farm']")).toBeVisible();
  await expect(page.locator(".prism-rule")).toHaveCount(0);

  await page.goto("/manage/branding");
  await expect(page.getByRole("heading", { name: "Make this stand yours" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Logo design · coming soon" })).toBeDisabled();
  await expect(page.getByTestId("preview-buyer")).toBeVisible();
  await expect(page.getByTestId("unsaved-branding")).toHaveText("Unsaved changes");
  await buyer.goto(`/s/${slug}`);
  await expect(buyer.locator(".band-dark")).toBeVisible();
  await page.getByLabel("Tagline (optional)").fill("Picked this morning");
  await page.getByRole("button", { name: "Barn red" }).click();
  await expect(page.getByRole("button", { name: "Save branding" })).toBeEnabled();
  await page.getByLabel("Different tagline on the sign").check();
  await page.getByLabel("Sign tagline").fill("Scan at the gate");
  await page
    .getByLabel("Logo (PNG, JPG or WebP, up to 300 KB)")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG_1PX });
  await expect(page.getByText("Logo added.")).toBeVisible();
  await page.getByRole("button", { name: "Save branding" }).click();
  await expect(page.getByText("Branding saved.")).toBeVisible();
  await expect(page.getByTestId("unsaved-branding")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save branding" })).toBeDisabled();
  await page.getByLabel("Sign photo (optional, print only)").setInputFiles({
    name: "stand.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  });
  await expect(page.getByText("Sign photo added.")).toBeVisible();

  await buyer.goto(`/s/${slug}`);
  await expect(buyer.getByText("Picked this morning")).toBeVisible();
  await expect(buyer.getByTestId("powered-by")).toBeVisible();
  await expect(buyer.getByTestId("payment-trust")).toBeVisible();
  await expect(buyer.locator(".band-dark")).toHaveCount(0);
  await expect(buyer.locator(".brand-stripe")).toBeVisible();
  const add = buyer.getByRole("button", { name: "Add Eggs" });
  const box = await add.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(56);

  await buyer.getByRole("button", { name: "Add Eggs" }).click();
  await buyer.getByRole("button", { name: "Pay $6.00" }).click();
  await buyer.getByRole("button", { name: "Pay $6.00 with Cash" }).click();
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();
  await expect(buyer.getByTestId("receipt")).toBeVisible();
  await expect(buyer.getByTestId("powered-by")).toBeVisible();

  await page.goto("/manage");
  await expect(page.getByTestId("tally-brand")).toContainText("Willow Creek Stand");
  await expect(page.locator("[data-owner-theme='farm']")).toBeVisible();
  await expect(page.getByTestId("owner-accent")).toHaveCSS("background-color", "rgb(122, 31, 31)");

  await page.goto("/manage/print?tab=sign");
  await expect(page.getByRole("link", { name: "Change logo and colors in Branding" })).toBeVisible();
  const sign = page.locator("[data-sign]");
  await expect(sign).toContainText("Scan at the gate");
  await expect(sign).not.toContainText("Picked this morning");
  await expect(sign).toContainText("Powered by Honor Stand");
  await expect(sign).toHaveCSS("background-color", "rgb(122, 31, 31)");
  await expect(sign.locator("[data-sign-photo]")).toBeVisible();
  await page.goto("/manage/branding");
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByRole("button", { name: "Remove photo" })).toHaveCount(0);
});

test("rejects bad logo and photo uploads and serves photo headers", async ({ page }) => {
  await startStand(page, "Upload Guard");
  await page.goto("/manage/branding");
  const origin = "http://localhost:3300";

  const svg = await page.request.put("/api/manage/logo", {
    headers: { Origin: origin, "Content-Type": "image/png" },
    data: Buffer.from("<svg onload=alert(1)>"),
  });
  expect(svg.status()).toBe(415);

  const html = await page.request.put("/api/manage/sign-photo", {
    headers: { Origin: origin, "Content-Type": "image/jpeg" },
    data: Buffer.from("<!doctype html><html><body>nope</body></html>"),
  });
  expect(html.status()).toBe(415);

  const huge = Buffer.alloc(500 * 1024 + 10, 1);
  PNG_1PX.copy(huge);
  const over = await page.request.put("/api/manage/sign-photo", {
    headers: { Origin: origin, "Content-Type": "image/png" },
    data: huge,
  });
  expect(over.status()).toBe(413);

  const ok = await page.request.put("/api/manage/sign-photo", {
    headers: { Origin: origin, "Content-Type": "application/octet-stream" },
    data: PNG_1PX,
  });
  expect(ok.status()).toBe(200);
  const standLink = await page.getByRole("link", { name: "View stand page" }).getAttribute("href");
  const slug = standLink!.replace("/s/", "");
  const photo = await page.request.get(`/api/sign-photo/${slug}?v=1`);
  expect(photo.status()).toBe(200);
  expect(photo.headers()["x-content-type-options"]).toBe("nosniff");
  expect(photo.headers()["content-security-policy"]).toBe("default-src 'none'");
  expect(photo.headers()["content-type"]).toMatch(/image\/png/);
});

test("payments page shows the Stripe branding help note after connect", async ({ page }) => {
  await startStand(page, "Stripe Note Stand");
  await page.goto("/manage/payments");
  await page.getByRole("button", { name: "Connect Stripe" }).click();
  await page.getByRole("button", { name: "Complete test onboarding" }).click();
  await expect(page.getByTestId("stripe-branding-note")).toContainText(
    "Change them in Stripe under Settings → Branding.",
  );
});
