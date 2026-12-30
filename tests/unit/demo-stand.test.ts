import { describe, expect, it } from "vitest";
import { MIGRATIONS } from "@/db/migrations";
import { PGlite } from "@electric-sql/pglite";
import { fromPglite } from "@/db";
import { DEMO_CARD_REFUSED, DEMO_NO_RECORDS, DEMO_SLUG, DEMO_STAND_NAME, DEMO_TAGLINE } from "@/lib/demo";
import { setStripeForTests } from "@/lib/stripe";
import { payCart } from "@/services/checkout";
import { seedDemoStand } from "@/services/demo";
import { createInvoice } from "@/services/invoices";
import { createHold } from "@/services/preorders";
import { addProduct, listProducts } from "@/services/products";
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
    expect(stand?.sign.tagline).toBe(DEMO_TAGLINE);
    const products = await listProducts(db, stand!.id);
    expect(products.map((p) => p.name)).toEqual([
      "Eggs (dozen)",
      "Sourdough loaf",
      "Wildflower honey",
      "Strawberry jam",
      "Maple syrup",
      "Fresh flowers (bunch)",
      "Ground beef (lb)",
      "Heirloom tomatoes",
    ]);
    expect(products.map((p) => p.category)).toEqual([
      "eggs",
      "baked",
      "other",
      "other",
      "other",
      "plants",
      "meats",
      "produce",
    ]);
    await seedDemoStand(db);
    await seedDemoStand(db);
    const again = await listProducts(db, stand!.id);
    expect(again).toHaveLength(8);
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

  it("refuses card checkout and never writes demo invoices, sales, or holds", async () => {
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
    await expect(
      createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] }),
    ).rejects.toThrow(DEMO_NO_RECORDS);
    await expect(
      createHold(db, stand, {
        itemId: eggs.id,
        qty: 1,
        windowId: eggs.id,
        buyerName: "Pat",
        buyerEmail: "pat@example.test",
      }),
    ).rejects.toThrow(DEMO_NO_RECORDS);
    const invoices = await db.query<{ n: number }>(
      "select count(*)::int as n from invoices where stand_id = $1",
      [stand.id],
    );
    const holds = await db.query<{ n: number }>(
      "select count(*)::int as n from preorder_orders where stand_id = $1",
      [stand.id],
    );
    expect(invoices[0]!.n).toBe(0);
    expect(holds[0]!.n).toBe(0);
  });

  it("cleanup migration deletes only demo stand invoices", async () => {
    const db = await freshDb();
    const demo = (await standBySlug(db, DEMO_SLUG))!;
    const { stand: other } = await createStand(db, {
      name: "Keep Sales",
      timeZone: "UTC",
      clientId: "keep-sales",
    });
    const otherEggs = await addProduct(db, other.id, { name: "Eggs", priceCents: 600 });
    await createInvoice(db, other, { lines: [{ productId: otherEggs.id, qty: 1 }] });
    await db.query(
      `insert into invoices (id, stand_id, number, token, status, total_cents)
       values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', $1, 1, 'demo-token-keep-out', 'open', 600)`,
      [demo.id],
    );
    const { MIGRATIONS } = await import("@/db/migrations");
    const cleanup = MIGRATIONS.find((m) => m.name === "011_demo_stand_cleanup")!;
    for (const stmt of cleanup.sql
      .split(/;\s*$/m)
      .map((s) => s.trim())
      .filter(Boolean)) {
      await db.query(stmt);
      await db.query(stmt);
    }
    const demoLeft = await db.query<{ n: number }>(
      "select count(*)::int as n from invoices where stand_id = $1",
      [demo.id],
    );
    const otherLeft = await db.query<{ n: number }>(
      "select count(*)::int as n from invoices where stand_id = $1",
      [other.id],
    );
    expect(demoLeft[0]!.n).toBe(0);
    expect(otherLeft[0]!.n).toBe(1);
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

  it("updates an existing unbranded demo row and leaves other stands alone", async () => {
    const db = await freshDb();
    const demo = (await standBySlug(db, DEMO_SLUG))!;
    await db.query("update stands set branding = $2, sign = $3 where id = $1", [
      demo.id,
      {},
      { ...demo.sign, tagline: "" },
    ]);
    const { stand: other } = await createStand(db, {
      name: "Neighbor Stand",
      timeZone: "UTC",
      clientId: "neighbor-1",
    });
    await db.query("update stands set branding = $2 where id = $1", [
      other.id,
      { preset: "barn-red", primary: "#7a1f1f", accent: "#f3d98b", surface: "#f6f0e1", saved: true },
    ]);

    await seedDemoStand(db);
    await seedDemoStand(db);

    const refreshed = (await standBySlug(db, DEMO_SLUG))!;
    expect(refreshed.isDemo).toBe(true);
    expect(refreshed.branding.saved).toBe(true);
    expect(refreshed.branding.preset).toBe("stand-green");
    expect(refreshed.branding.primary).toBe("#2f5d3a");
    expect(refreshed.sign.tagline).toBe(DEMO_TAGLINE);

    const kept = (await standBySlug(db, other.slug))!;
    expect(kept.branding.preset).toBe("barn-red");
    expect(kept.branding.saved).toBe(true);
    expect(kept.isDemo).toBe(false);
  });

  it("migration 005 brands an existing unbranded demo row only", async () => {
    const pg = new PGlite();
    const db = fromPglite(pg as never);
    await db.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const demoAt = MIGRATIONS.findIndex((x) => x.name === "005_demo_stand_branding");
    for (const m of MIGRATIONS.slice(0, demoAt)) {
      for (const stmt of m.sql
        .split(/;\s*$/m)
        .map((s) => s.trim())
        .filter(Boolean))
        await db.query(stmt);
      await db.query("insert into schema_migrations (name) values ($1)", [m.name]);
    }
    await db.query(
      `insert into stands (id, slug, name, time_zone, owner_key_hash, payments, sign, branding, is_demo, setup)
       values
         ('8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e01', 'sunny-acres', 'Sunny Acres Farm Stand', 'America/Chicago', 'hash', '{}', $1, '{}', true, '{}'),
         ('11111111-1111-1111-1111-111111111111', 'other-stand', 'Other Stand', 'America/Chicago', 'hash', '{}', $2, $3, false, '{}')`,
      [
        { title: "Sunny Acres Farm Stand", tagline: "", footer: "", bg: "#ffffff", fg: "#111111" },
        { title: "Other Stand", tagline: "Keep me", footer: "", bg: "#ffffff", fg: "#111111" },
        { preset: "barn-red", primary: "#7a1f1f", accent: "#f3d98b", surface: "#f6f0e1", saved: true },
      ],
    );

    const migration = MIGRATIONS[demoAt]!;
    const stmts = migration.sql
      .split(/;\s*$/m)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of stmts) await db.query(stmt);
    for (const stmt of stmts) await db.query(stmt);

    const demo = await db.query<{ branding: { saved?: boolean; preset?: string }; sign: { tagline?: string }; is_demo: boolean }>(
      "select branding, sign, is_demo from stands where slug = 'sunny-acres'",
    );
    const other = await db.query<{ branding: { preset?: string }; sign: { tagline?: string } }>(
      "select branding, sign from stands where slug = 'other-stand'",
    );
    expect(demo[0]!.is_demo).toBe(true);
    expect(demo[0]!.branding).toMatchObject({ saved: true, preset: "stand-green" });
    expect(demo[0]!.sign.tagline).toBe(DEMO_TAGLINE);
    expect(other[0]!.branding.preset).toBe("barn-red");
    expect(other[0]!.sign.tagline).toBe("Keep me");
  });
});
