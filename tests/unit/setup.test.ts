import { describe, expect, it } from "vitest";
import { deriveSetupProgress } from "@/lib/setup";
import { addProduct } from "@/services/products";
import {
  finishSetup,
  markCashOnly,
  setupProgress,
  skipSetupStep,
} from "@/services/setup";
import { createStand, standBySlug, updatePayments } from "@/services/stands";
import { freshDb } from "./db";

describe("setup progress derivation", () => {
  it("resumes at the first unfinished step and counts real data", () => {
    const empty = deriveSetupProgress(
      {},
      { productCount: 0, chargesEnabled: false, hasPaymentHandle: false, brandingSaved: false },
    );
    expect(empty.current).toBe("items");
    expect(empty.total).toBe(4);
    expect(empty.showChecklist).toBe(true);

    const withItems = deriveSetupProgress(
      {},
      { productCount: 2, chargesEnabled: false, hasPaymentHandle: false, brandingSaved: false },
    );
    expect(withItems.current).toBe("branding");
    expect(withItems.steps.find((s) => s.id === "items")?.done).toBe(true);

    const skippedPay = deriveSetupProgress(
      { skipped: ["branding", "pay"] },
      { productCount: 1, chargesEnabled: false, hasPaymentHandle: false, brandingSaved: false },
    );
    expect(skippedPay.current).toBe("print");
    expect(skippedPay.steps.find((s) => s.id === "pay")?.skipped).toBe(true);

    const ready = deriveSetupProgress(
      { skipped: ["branding", "print"], cashOnlyAt: "2026-12-29T00:00:00.000Z" },
      { productCount: 1, chargesEnabled: false, hasPaymentHandle: false, brandingSaved: false },
    );
    expect(ready.current).toBe("ready");
    expect(ready.finished).toBe(true);
  });

  it("hides the checklist after dismiss, and does not force finished stands", () => {
    const dismissed = deriveSetupProgress(
      { dismissedAt: "2026-12-29T00:00:00.000Z" },
      { productCount: 0, chargesEnabled: false, hasPaymentHandle: false, brandingSaved: false },
    );
    expect(dismissed.showChecklist).toBe(false);

    const paid = deriveSetupProgress(
      { finishedAt: "2026-12-29T00:00:00.000Z", skipped: ["print"] },
      { productCount: 3, chargesEnabled: true, hasPaymentHandle: true, brandingSaved: true },
    );
    expect(paid.showChecklist).toBe(false);
    expect(paid.finished).toBe(true);
  });
});

describe("setup persistence", () => {
  it("saves skip, cash-only, and finish on the stand", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, {
      name: "Setup Farm",
      timeZone: "UTC",
      clientId: "setup-1",
    });
    await addProduct(db, stand.id, { name: "Eggs", priceCents: 600 });
    await skipSetupStep(db, stand, "items");
    const afterSkip = (await standBySlug(db, stand.slug))!;
    await markCashOnly(db, afterSkip);
    const afterPay = await setupProgress(db, (await standBySlug(db, stand.slug))!);
    expect(afterPay.steps.find((s) => s.id === "items")?.done).toBe(true);
    expect(afterPay.current).toBe("branding");
    await skipSetupStep(db, (await standBySlug(db, stand.slug))!, "branding");
    const afterBrand = await setupProgress(db, (await standBySlug(db, stand.slug))!);
    expect(afterBrand.current).toBe("print");
    await finishSetup(db, (await standBySlug(db, stand.slug))!);
    const done = await setupProgress(db, (await standBySlug(db, stand.slug))!);
    expect(done.finished).toBe(true);
    await updatePayments(db, stand.id, { venmo: "setupfarm", cash: true });
  });
});
