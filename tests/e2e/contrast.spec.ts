import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { addProduct, buyerPage, setVenmoAndCash, startStand } from "./helpers";

// Measures the real rendered colors of every visible piece of text and checks WCAG AA
// (4.5:1, or 3:1 for large text). Colors are normalized through a canvas so any CSS color
// syntax (hex, rgb, color-mix, oklch) is read as plain sRGB.

type Row = { page: string; text: string; fg: string; bg: string; ratio: number; need: number };

async function measure(page: Page): Promise<Omit<Row, "page">[]> {
  return page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (css: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const hex = (c: number[]) =>
      "#" +
      c
        .slice(0, 3)
        .map((n) => n.toString(16).padStart(2, "0"))
        .join("");

    const backdrop = (el: Element): number[] | "image" => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.backgroundImage !== "none") return "image";
        const c = rgba(cs.backgroundColor);
        if (c[3] > 0.99) return c;
      }
      return [255, 255, 255, 1];
    };

    const out: { text: string; fg: string; bg: string; ratio: number; need: number }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      const el = n.parentElement;
      if (!text || !el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || el.getClientRects().length === 0)
        continue;
      const bg = backdrop(el);
      if (bg === "image") continue; // text is never placed on the gradient (brand rule)
      const fgc = rgba(cs.color);
      const l1 = lum(fgc);
      const l2 = lum(bg);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const size = parseFloat(cs.fontSize);
      const bold = parseInt(cs.fontWeight, 10) >= 700;
      const large = size >= 24 || (size >= 18.66 && bold);
      out.push({
        text: text.slice(0, 40),
        fg: hex(fgc),
        bg: hex(bg),
        ratio: Math.round(ratio * 100) / 100,
        need: large ? 3 : 4.5,
      });
    }
    return out;
  });
}

test("branded buyer, receipt and tally pages meet WCAG AA contrast", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const { slug } = await startStand(page, "Brand Contrast");
  await addProduct(page, "Honey", "12");
  await setVenmoAndCash(page, "brand-contrast");
  await page.goto("/manage/branding");
  await page.getByRole("button", { name: "Hollow navy" }).click();
  await page.getByLabel("Tagline (optional)").fill("From the hollow");
  await page.getByRole("button", { name: "Save branding" }).click();
  await expect(page.getByText("Branding saved.")).toBeVisible();

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  const standFails = (await measure(buyer)).filter((r) => r.ratio < r.need);
  expect(standFails, JSON.stringify(standFails, null, 2)).toEqual([]);
  await buyer.goto(`/s/${slug}/today`);
  const liveFails = (await measure(buyer)).filter((r) => r.ratio < r.need);
  expect(liveFails, JSON.stringify(liveFails, null, 2)).toEqual([]);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Honey" }).click();
  await buyer.getByRole("button", { name: "Pay $12.00" }).click();
  await buyer.getByRole("button", { name: /with Cash/ }).click();
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();
  await expect(buyer.getByTestId("receipt")).toBeVisible();
  const receiptFails = (await measure(buyer)).filter((r) => r.ratio < r.need);
  expect(receiptFails, JSON.stringify(receiptFails, null, 2)).toEqual([]);
  await page.goto("/manage");
  const tallyFails = (await measure(page)).filter((r) => r.ratio < r.need);
  expect(tallyFails, JSON.stringify(tallyFails, null, 2)).toEqual([]);
});

test("all text meets WCAG AA contrast (criterion 12)", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90_000);
  const { slug } = await startStand(page, "Contrast Stand");
  await addProduct(page, "Eggs", "6", "0");
  await addProduct(page, "Honey", "12");
  await setVenmoAndCash(page, "contrast-stand");
  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto(`/s/${slug}`);
  await buyer.getByRole("button", { name: "Add Honey" }).click();
  await buyer.getByRole("button", { name: "Pay $12.00" }).click();
  await expect(buyer.getByRole("dialog")).toBeVisible();

  const all: Row[] = [];
  const add = async (name: string, p: Page) => {
    for (const r of await measure(p)) all.push({ page: name, ...r });
  };
  await add("pay sheet", buyer);
  await buyer.getByRole("button", { name: /with Cash/ }).click();
  await buyer.getByRole("button", { name: "I left cash in the box" }).click();
  await expect(buyer.getByTestId("receipt")).toBeVisible();
  await add("receipt", buyer);
  await buyer.goto(`/s/${slug}`);
  await add("stand page", buyer);
  await buyer.goto(`/s/${slug}/today`);
  await add("live page", buyer);
  await buyer.goto("/s/sunny-acres");
  await add("demo stand", buyer);
  await buyer.goto("/s/sunny-acres/today");
  await add("demo live page", buyer);
  await page.goto("/manage/setup");
  await add("setup", page);
  for (const [name, url] of [
    ["home", "/"],
    ["sales", "/manage"],
    ["products", "/manage/products"],
    ["payments", "/manage/payments"],
    ["print labels", "/manage/print"],
    ["branding", "/manage/branding"],
    ["settings", "/manage/settings"],
  ] as const) {
    await page.goto(url);
    await add(name, page);
  }
  expect(all.length).toBeGreaterThan(40);
  const failures = all.filter((r) => r.ratio < r.need);
  expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);

  if (process.env.EVIDENCE && info.project.name === "desktop-1280") {
    const pairs = new Map<string, Row & { count: number }>();
    for (const r of all) {
      const k = `${r.fg}|${r.bg}|${r.need}`;
      pairs.set(k, { ...r, count: (pairs.get(k)?.count ?? 0) + 1 });
    }
    const rows = [...pairs.values()].sort((a, b) => a.ratio - b.ratio);
    const md = [
      "# Contrast report (measured in the browser)",
      "",
      `${all.length} text runs across owner and buyer pages. Lowest ratio first. Need 4.5, or 3 for large text.`,
      "",
      "| Text color | Background | Ratio | Needs | Runs | Example |",
      "|---|---|---|---|---|---|",
      ...rows.map(
        (r) =>
          `| ${r.fg} | ${r.bg} | ${r.ratio} | ${r.need} | ${r.count} | ${r.text.replace(/\|/g, "/")} |`,
      ),
      "",
      "Result: every text run passes.",
    ].join("\n");
    const dir = path.join(__dirname, "..", "..", ".factory", "evidence");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "contrast-report.md"), md + "\n");
  }
});
