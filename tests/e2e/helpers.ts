import { expect, type Browser, type Page } from "@playwright/test";

/** Each simulated device gets its own network address, so the per-network stand limit applies per test. */
export async function asNewDevice(page: Page) {
  const ip = `10.${rand()}.${rand()}.${rand()}`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
}
const rand = () => Math.floor(Math.random() * 250) + 1;

export async function startStand(
  page: Page,
  name: string,
): Promise<{ slug: string; credential: string }> {
  await asNewDevice(page);
  await page.goto("/start");
  await page.getByLabel("Stand name").fill(name);
  await page.getByRole("button", { name: "Start my stand" }).click();
  const credential = (await page.getByTestId("owner-key").textContent())!.trim();
  await page.getByLabel("I saved my owner card").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Add what you sell" })).toBeVisible();
  await page.goto("/manage/products");
  await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  const href = await page.getByRole("link", { name: "View stand page" }).getAttribute("href");
  return { slug: href!.replace("/s/", ""), credential };
}

export async function addProduct(page: Page, name: string, price: string, stock?: string) {
  const form = page.getByRole("form", { name: "Add a product" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Price").fill(price);
  if (stock !== undefined) {
    await form.getByLabel("Track stock").check();
    await form.getByLabel("In stock").fill(stock);
  }
  await form.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("list", { name: "Products" })).toContainText(name);
}

export async function setVenmoAndCash(page: Page, venmo: string) {
  await page.goto("/manage/payments");
  await page.getByLabel("Venmo username").fill(venmo);
  await page.getByRole("button", { name: "Save payment options" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");
}

export async function buyerPage(browser: Browser, baseURL: string | undefined) {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  return ctx.newPage();
}

export async function productId(page: Page, name: string): Promise<string> {
  return (await page
    .locator("ul[aria-label='For sale'] li", { hasText: name })
    .getAttribute("data-id"))!;
}

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
