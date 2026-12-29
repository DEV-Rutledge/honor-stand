import { describe, expect, it } from "vitest";
import { DEMO_CARD_REFUSED, DEMO_SLUG, DEMO_STAND_NAME } from "@/lib/demo";
import { setStripeForTests } from "@/lib/stripe";
import { payCart, startCheckout } from "@/services/checkout";
import { seedDemoStand } from "@/services/demo";
import { createInvoice, invoiceByToken } from "@/services/invoices";
import { listProducts } from "@/services/products";
import { authenticate, createStand, standBySlug } from "@/services/stands";
import { freshDb } from "./db";

describe("demo stand", () => {
  it("seeds Sunny Acres once and stays idempotent", async () => {
    const db = await freshDb();
    const stand = await standBySlug(db, DEMO_SLUG);
    expect(stand?.name).toBe(DEMO_STAND_NAME);
    expect(stand?.isDemo).toBe(true);
    expect(stand?.branding.saved).toBe(true);
    expect(stand?.branding.preset).toBe("stand-green");
    expect(stand?.sign.tagline).toBe("Fresh from our farm");
    const products = await listProducts(db, stand!.id);
    expect(products.map((p) => p.name)).toEqual([
      "Eggs (dozen)",
      "Sourdough loaf",
      "Wildflower honey",
      "Strawberry jam",
      "Maple syrup",
      "Fresh flowers (bunch)",
    ]);
    await seedDemoStand(db);
    await seedDemoStand(db);
    const again = await listProducts(db, stand!.id);
    expect(again).toHaveLength(6);
    const rows = await db.query<{ n: number }>(
      "select count(*)::int as n from stands where slug = $1",
      [DEMO_SLUG],
    );
    expect(rows[0]!.n).toBe(1);
  });

  it("has no usable owner key", async () => {
    const db = await freshDb();
    const stand = await standBySlug(db, DEMO_SLUG);
    expect(await authenticate(db, `${stand!.id}.not-the-demo-key-value-here`)).toBeNull();
    const hash = await db.query<{ owner_key_hash: string }>(
      "select owner_key_hash from stands where slug = $1",
      [DEMO_SLUG],
    );
    expect(hash[0]!.owner_key_hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("refuses card checkout and still allows a cash walkthrough invoice", async () => {
    const db = await freshDb();
    setStripeForTests(null);
    const stand = (await standBySlug(db, DEMO_SLUG))!;
    const eggs = (await listProducts(db, stand.id))[0]!;
    await expect(
      payCart(
        db,
        stand,
        { lines: [{ productId: eggs.id, qty: 1 }] },
        "https://honorstand.test",
        { saveCard: false, buyerKey: null },
      ),
    ).rejects.toThrow(DEMO_CARD_REFUSED);
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await expect(
      startCheckout(db, stand, inv, "https://honorstand.test", {
        saveCard: false,
        buyerKey: null,
      }),
    ).rejects.toThrow(DEMO_CARD_REFUSED);
    const found = await invoiceByToken(db, inv.token);
    expect(found?.standId).toBe(stand.id);
    expect(found?.invoice.status).toBe("open");
  });

  it("does not overwrite a farmer stand that already uses the demo slug", async () => {
    const db = await freshDb();
    await db.query("delete from products where stand_id = (select id from stands where slug = $1)", [
      DEMO_SLUG,
    ]);
    await db.query("delete from stands where slug = $1", [DEMO_SLUG]);
    const { stand } = await createStand(db, {
      name: "Farmer Sunny",
      timeZone: "UTC",
      clientId: "farmer-demo",
    });
    await db.query("update stands set slug = $2, is_demo = false where id = $1", [
      stand.id,
      DEMO_SLUG,
    ]);
    await seedDemoStand(db);
    const kept = await standBySlug(db, DEMO_SLUG);
    expect(kept?.id).toBe(stand.id);
    expect(kept?.isDemo).toBe(false);
    expect(kept?.name).toBe("Farmer Sunny");
  });
});
