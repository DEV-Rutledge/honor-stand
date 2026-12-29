import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { asNewDevice, buyerPage, startStand } from "./helpers";

const ADMIN_KEY = "e2e-admin-key-honor-stand-32chars";

async function expectMascotBottomRight(page: Page) {
  const mascot = page.getByRole("button", { name: "Send feedback or request a feature" });
  await expect(mascot).toBeVisible();
  const box = await mascot.boundingBox();
  const viewport = page.viewportSize();
  expect(box).toBeTruthy();
  expect(viewport).toBeTruthy();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(64);
  expect(box!.width).toBeLessThanOrEqual(72);
  expect(box!.x + box!.width).toBeGreaterThan(viewport!.width - 96);
  expect(box!.y + box!.height).toBeGreaterThan(viewport!.height - 40);
  expect(box!.y).toBeGreaterThan(viewport!.height / 2);
  return { mascot, box: box!, viewport: viewport! };
}

test("owner can send feedback from the mascot and hide the button", async ({ page }) => {
  await startStand(page, "Mascot Farm");
  await page.goto("/manage");
  const { mascot } = await expectMascotBottomRight(page);

  await mascot.click();
  const dialog = page.getByRole("dialog", { name: "Tell Ryan what you think" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Ryan will see your message")).toBeVisible();
  await dialog.getByLabel("Your message").fill("Please add a weekly sales summary");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Thanks! Ryan will read this.");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);

  await mascot.click();
  await page.getByRole("button", { name: "Hide this button" }).click();
  await expect(mascot).toHaveCount(0);
  await page.goto("/manage/settings");
  await page.getByLabel("Show the feedback button").check();
  await page.goto("/manage");
  await expect(
    page.getByRole("button", { name: "Send feedback or request a feature" }),
  ).toBeVisible();
});

test("mascot stays fixed at the bottom-right while the owner page scrolls", async ({ page }) => {
  await startStand(page, "Scroll Farm");
  await page.goto("/manage");
  await expectMascotBottomRight(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expectMascotBottomRight(page);
  const footer = page.locator("footer");
  await expect(footer).toBeVisible();
  const mascotBox = await page.getByTestId("feedback-mascot").boundingBox();
  const privacy = footer.getByRole("link", { name: "Privacy" });
  const privacyBox = await privacy.boundingBox();
  expect(mascotBox && privacyBox).toBeTruthy();
  const overlap =
    mascotBox!.x < privacyBox!.x + privacyBox!.width &&
    mascotBox!.x + mascotBox!.width > privacyBox!.x &&
    mascotBox!.y < privacyBox!.y + privacyBox!.height &&
    mascotBox!.y + mascotBox!.height > privacyBox!.y;
  expect(overlap).toBe(false);
});

test("reduced motion keeps the mascot still in the bottom-right corner", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await startStand(page, "Still Farm");
  await page.goto("/manage");
  const { mascot, box } = await expectMascotBottomRight(page);
  await expect(mascot).toHaveAttribute("data-motion", "paused");
  await page.waitForTimeout(1200);
  const later = await mascot.boundingBox();
  expect(later?.x).toBeCloseTo(box.x, 0);
  expect(later?.y).toBeCloseTo(box.y, 0);
});

test("mascot stays clickable while walking", async ({ page }) => {
  await startStand(page, "Walk Farm");
  await page.goto("/manage");
  const mascot = page.getByRole("button", { name: "Send feedback or request a feature" });
  await expect(mascot).toBeVisible();
  await expect(mascot).toHaveAttribute("data-motion", "walk", { timeout: 15_000 });
  const box = await mascot.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page.getByRole("dialog", { name: "Tell Ryan what you think" })).toBeVisible();
  await expect(mascot).toHaveAttribute("data-motion", "paused");
});

test("feedback sheet is keyboard operable and Esc closes it", async ({ page }) => {
  await startStand(page, "Keyboard Farm");
  await page.goto("/manage/products");
  const mascot = page.getByRole("button", { name: "Send feedback or request a feature" });
  await mascot.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(mascot).toBeFocused();
});

test("buyer pages, sign-in, start, and home have no mascot", async ({ page, browser, baseURL }) => {
  const { slug } = await startStand(page, "No Buyer Mascot");
  for (const pathName of ["/", "/start", "/manage/signin", `/s/${slug}`]) {
    const visitor = pathName.startsWith("/s/") ? await buyerPage(browser, baseURL) : page;
    await visitor.goto(pathName);
    await expect(visitor.getByTestId("feedback-mascot")).toHaveCount(0);
  }
});

test("owner API rejects signed-out, cross-origin, and oversized feedback", async ({
  page,
  browser,
  baseURL,
}) => {
  await startStand(page, "Guard Farm");
  const origin = new URL(baseURL!).origin;
  const stranger = await buyerPage(browser, baseURL);
  const signedOut = await stranger.request.post("/api/manage/feedback", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { kind: "idea", message: "Hello from a stranger" },
  });
  expect(signedOut.status()).toBe(401);

  const cross = await page.request.post("/api/manage/feedback", {
    headers: { Origin: "https://evil.example.com", "Content-Type": "application/json" },
    data: { kind: "idea", message: "Cross origin note" },
  });
  expect(cross.status()).toBe(403);

  const huge = await page.request.post("/api/manage/feedback", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { kind: "idea", message: "x".repeat(9000) },
  });
  expect(huge.status()).toBe(413);

  const notJson = await page.request.post("/api/manage/feedback", {
    headers: { Origin: origin, "Content-Type": "text/plain" },
    data: "kind=idea",
  });
  expect(notJson.status()).toBe(415);
});

test("admin review is closed to owners and opens with the admin key", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const note = `<script>alert(1)</script> more labels ${info.project.name} ${Date.now()}`;
  await startStand(page, "Review Farm");
  await page.goto("/manage");
  await page.getByRole("button", { name: "Send feedback or request a feature" }).click();
  await page.getByLabel("Your message").fill(note);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Thanks! Ryan will read this.");

  await page.goto("/admin/feedback");
  await expect(page).toHaveURL(/\/admin$/);

  const origin = new URL(baseURL!).origin;
  const ownerExport = await page.request.get("/api/admin/feedback/export");
  expect(ownerExport.status()).toBe(401);

  const admin = await buyerPage(browser, baseURL);
  await asNewDevice(admin);
  const wrong = await admin.request.post("/api/admin/signin", {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data: { key: "definitely-not-the-admin-key-value" },
  });
  expect(wrong.status()).toBe(401);

  await admin.goto("/admin");
  await admin.getByLabel("Admin key").fill(ADMIN_KEY);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Feedback" })).toBeVisible();
  const row = admin.getByTestId("feedback-row").filter({ hasText: note });
  await expect(row).toContainText(note);
  await expect(admin.locator("script", { hasText: "alert(1)" })).toHaveCount(0);

  await row.getByLabel("Status").selectOption("reviewing");
  await row.getByLabel("Private note").fill("Check print sizes");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row.getByRole("status")).toContainText("Saved");

  await admin.goto(`/admin/feedback?status=reviewing&q=${encodeURIComponent(note)}`);
  await expect(admin.getByTestId("feedback-row")).toHaveCount(1);

  const csv = await admin.request.get(
    `/api/admin/feedback/export?status=reviewing&q=${encodeURIComponent(note)}`,
  );
  expect(csv.ok()).toBe(true);
  const text = await csv.text();
  expect(text).toContain("more labels");
  expect(text).toContain("reviewing");
});

test("built client bundles do not contain the admin key", async () => {
  const root = path.join(process.cwd(), ".next");
  const hits: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|html|css|json)$/.test(entry.name)) {
        const text = fs.readFileSync(full, "utf8");
        if (text.includes(ADMIN_KEY)) hits.push(full);
      }
    }
  };
  walk(path.join(root, "static"));
  expect(hits).toEqual([]);
});
