import { expect, test } from "@playwright/test";
import { buyerPage, startStand } from "./helpers";
import { SUPPORT_EMAIL, supportMailto } from "../../src/lib/support";

test("support mailto shows for farmers and on the public footer, not on buyer stand pages", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  const homeMail = page.locator("footer").getByRole("link", { name: SUPPORT_EMAIL });
  await expect(homeMail).toBeVisible();
  await expect(homeMail).toHaveAttribute("href", supportMailto());

  await startStand(page, "Help Farm");
  await page.goto("/manage/setup");
  await expect(page.getByText("Stuck? Email Ryan at")).toBeVisible();
  await expect(page.getByRole("link", { name: SUPPORT_EMAIL }).first()).toHaveAttribute(
    "href",
    supportMailto(),
  );

  await page.goto("/manage/settings");
  await expect(page.getByRole("heading", { name: "Help & support" })).toBeVisible();
  await expect(page.getByRole("link", { name: SUPPORT_EMAIL }).first()).toBeVisible();

  await page.goto("/manage");
  await expect(page.locator("footer").getByRole("link", { name: SUPPORT_EMAIL })).toBeVisible();

  await page.goto("/manage/payments?stripe=permission");
  const stripeAlert = page.locator("p[role='alert']");
  await expect(stripeAlert).toContainText("Contact support");
  await expect(stripeAlert).toContainText(SUPPORT_EMAIL);
  await expect(page.getByText("Contact support:")).toBeVisible();

  const buyer = await buyerPage(browser, baseURL);
  await buyer.goto("/s/sunny-acres");
  await expect(buyer.getByRole("heading", { name: "Sunny Acres Farm Stand" })).toBeVisible();
  await expect(buyer.getByText(SUPPORT_EMAIL)).toHaveCount(0);
  await expect(buyer.getByRole("link", { name: SUPPORT_EMAIL })).toHaveCount(0);

  await buyer.goto("/s/does-not-exist-stand");
  await expect(
    buyer.getByText("For a purchase or payment, contact the farmer who runs the stand."),
  ).toBeVisible();
});
