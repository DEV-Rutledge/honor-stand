import { expect, test } from "@playwright/test";
import { SHEETS } from "../../src/lib/labels";
import { addProduct, setVenmoAndCash, startStand } from "./helpers";

const PX = 96; // CSS pixels per inch
const MM_PX = PX / 25.4;
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("every label preset prints at its real size, within 1 mm (criterion 8)", async ({ page }) => {
  await startStand(page, "Label Test");
  await addProduct(page, "Eggs (dozen)", "6");
  await addProduct(page, "Honey", "12");
  await page.goto("/manage/print");
  for (const s of SHEETS) {
    await page.emulateMedia({ media: "screen" });
    await page.getByLabel("Label sheet").selectOption(s.id);
    await page.emulateMedia({ media: "print" });
    const box = (await page.locator("[data-label]").first().boundingBox())!;
    expect(Math.abs(box.width - s.labelW * PX), `${s.id} width`).toBeLessThan(MM_PX);
    expect(Math.abs(box.height - s.labelH * PX), `${s.id} height`).toBeLessThan(MM_PX);
    const pageBox = (await page.locator("[data-page]").first().boundingBox())!;
    expect(Math.abs(pageBox.width - s.pageW * PX), `${s.id} page`).toBeLessThan(MM_PX);
    const first = (await page.locator("[data-label]").first().boundingBox())!;
    expect(Math.abs(first.x - pageBox.x - s.left * PX), `${s.id} left margin`).toBeLessThan(MM_PX);
    expect(Math.abs(first.y - pageBox.y - s.top * PX), `${s.id} top margin`).toBeLessThan(MM_PX);
  }
});

test("custom sheets, copies, start position and QR-only small labels", async ({ page }) => {
  await startStand(page, "Custom Test");
  await addProduct(page, "Jam", "7");
  await page.goto("/manage/print");
  await page.getByLabel("Copies of Jam").fill("5");
  await expect(page.getByRole("button", { name: "Print 5 labels" })).toBeVisible();

  await page.getByLabel("Label sheet").selectOption("avery-5167");
  await expect(page.locator("[data-label]").first()).not.toContainText("Jam"); // QR only
  await page.getByLabel("Label sheet").selectOption("avery-5160");
  await expect(page.locator("[data-label]").first()).toContainText("Jam");

  await page.getByLabel("Start at label #").fill("4");
  await page.emulateMedia({ media: "print" });
  const pageBox = (await page.locator("[data-page]").first().boundingBox())!;
  const first = (await page.locator("[data-label]").first().boundingBox())!;
  expect(Math.abs(first.y - pageBox.y - 1.5 * PX)).toBeLessThan(MM_PX); // row 2
  await page.emulateMedia({ media: "screen" });

  await page.getByLabel("Label sheet").selectOption("custom");
  await page.getByLabel("Unit").selectOption("mm");
  await page.getByRole("spinbutton", { name: "Page width" }).fill("210");
  await page.getByRole("spinbutton", { name: "Page height" }).fill("297");
  await page.getByRole("spinbutton", { name: "Label width" }).fill("60");
  await page.getByRole("spinbutton", { name: "Label height" }).fill("40");
  await page.getByRole("spinbutton", { name: "Columns", exact: true }).fill("3");
  await page.getByRole("spinbutton", { name: "Rows", exact: true }).fill("6");
  await page.getByRole("spinbutton", { name: "Top margin" }).fill("10");
  await page.getByRole("spinbutton", { name: "Left margin" }).fill("10");
  await page.getByRole("spinbutton", { name: "Gap between columns" }).fill("5");
  await page.getByRole("spinbutton", { name: "Gap between rows" }).fill("5");
  await page.emulateMedia({ media: "print" });
  const box = (await page.locator("[data-label]").first().boundingBox())!;
  expect(Math.abs(box.width - 60 * MM_PX)).toBeLessThan(MM_PX);
  expect(Math.abs(box.height - 40 * MM_PX)).toBeLessThan(MM_PX);
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("spinbutton", { name: "Columns", exact: true }).fill("9");
  await expect(page.getByText(/don't fit on that page/)).toBeVisible();
});

test("the sign has a title line, tagline, footer, logo, colors and sizes (criterion 9)", async ({
  page,
}) => {
  await startStand(page, "Sunny Acres");
  await setVenmoAndCash(page, "sunny-acres");
  await page.goto("/manage/print?tab=sign");
  await page.getByLabel("Title line").fill("Sunny Acres Farm Stand");
  await page.getByLabel("Footer line (optional)").fill("Thank you for supporting our farm");
  await page.getByLabel("Use different colors for the sign").check();
  await page.getByLabel("Colors", { exact: true }).selectOption("forest");
  const sign = page.locator("[data-sign]");
  await expect(sign).toContainText("Sunny Acres Farm Stand");
  await expect(sign).toContainText("Thank you for supporting our farm");
  await expect(sign).toContainText("Pay directly: Venmo @sunny-acres · Cash");
  await expect(sign).toHaveCSS("background-color", "rgb(31, 77, 43)");
  // The QR code stays black on white whatever the colors.
  const qrFill = await page.locator("[data-sign-qr] svg path").first().getAttribute("fill");
  expect(["#ffffff", "#000000"]).toContain(qrFill);

  await page.getByRole("button", { name: "Save sign" }).click();
  await expect(page.getByText("Sign saved.")).toBeVisible();

  await page.goto("/manage/branding");
  await page
    .getByLabel("Logo (PNG, JPG or WebP, up to 300 KB)")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG_1PX });
  await expect(page.getByText("Logo added.")).toBeVisible();
  await page.getByLabel("Tagline (optional)").fill("Fresh eggs and honey");
  await page.getByRole("button", { name: "Save branding" }).click();
  await expect(page.getByText("Branding saved.")).toBeVisible();
  await page.goto("/manage/print?tab=sign");
  await expect(sign.locator("img")).toHaveAttribute("src", /\/api\/logo\//);
  await expect(sign).toContainText("Fresh eggs and honey");
  await page.goto("/manage/branding");
  await page.getByLabel("Logo (PNG, JPG or WebP, up to 300 KB)").setInputFiles({
    name: "evil.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg onload=alert(1)>"),
  });
  await expect(page.getByText("Use a PNG, JPG or WebP image")).toBeVisible();
  await page.goto("/manage/print?tab=sign");
  await page.getByLabel("Use different colors for the sign").check();

  await page.getByRole("button", { name: "Save sign" }).click();
  await expect(page.getByText("Sign saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Title line")).toHaveValue("Sunny Acres Farm Stand");

  await page.getByLabel("Use different colors for the sign").check();
  await page.getByLabel("Background color").fill("#ffffff");
  await page.getByLabel("Text color").fill("#eeeeee");
  await expect(page.getByText(/too close to read/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save sign" })).toBeDisabled();

  await page.getByLabel("Colors", { exact: true }).selectOption("classic");
  for (const [id, w, h] of [
    ["letter", 8.5, 11],
    ["tabloid", 11, 17],
    ["card-5x7", 5, 7],
    ["tent", 8.5, 11],
  ] as const) {
    await page.getByLabel("Size").selectOption(id);
    await page.emulateMedia({ media: "print" });
    const box = (await page.locator("[data-page]").boundingBox())!;
    expect(Math.abs(box.width - w * PX), id).toBeLessThan(MM_PX);
    expect(Math.abs(box.height - h * PX), id).toBeLessThan(MM_PX);
    await page.emulateMedia({ media: "screen" });
  }
  await expect(page.locator("[data-sign]")).toHaveCount(2); // table tent: both sides
});
