import { describe, expect, it } from "vitest";
import {
  addProduct,
  isSoldOut,
  listProducts,
  moveProduct,
  NotFound,
  setHidden,
  updateProduct,
} from "@/services/products";
import {
  authenticate,
  createStand,
  RateLimited,
  standBySlug,
  updatePayments,
  updateSign,
} from "@/services/stands";
import { freshDb } from "./db";

const mk = (db: Awaited<ReturnType<typeof freshDb>>, name = "Sunny Acres", clientId = "1.2.3.4") =>
  createStand(db, { name, timeZone: "America/Chicago", clientId });

describe("stands and owner keys", () => {
  it("creates a stand with a slug and authenticates only with the right key", async () => {
    const db = await freshDb();
    const { stand, ownerKey } = await mk(db);
    expect(stand.slug).toMatch(/^sunny-acres-[a-z2-9]{5}$/);
    expect((await authenticate(db, `${stand.id}.${ownerKey}`))?.id).toBe(stand.id);
    expect(await authenticate(db, `${stand.id}.${ownerKey}x`)).toBeNull();
    expect(await authenticate(db, `${stand.id}`)).toBeNull();
    expect(await authenticate(db, "not-a-uuid.aaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBeNull();
    expect((await standBySlug(db, stand.slug))?.name).toBe("Sunny Acres");
  });

  it("never stores the owner key itself", async () => {
    const db = await freshDb();
    const { stand, ownerKey } = await mk(db);
    const rows = await db.query<{ owner_key_hash: string }>(
      "select owner_key_hash from stands where id = $1",
      [stand.id],
    );
    expect(rows[0]!.owner_key_hash).not.toContain(ownerKey);
  });

  it("limits new stands per network", async () => {
    const db = await freshDb();
    for (let i = 0; i < 5; i++) await mk(db, `Stand ${i}`);
    await expect(mk(db, "One more")).rejects.toBeInstanceOf(RateLimited);
    await expect(mk(db, "Other network", "5.6.7.8")).resolves.toBeTruthy();
  });

  it("validates payment handles and only allows Square's own hosts", async () => {
    const db = await freshDb();
    const { stand } = await mk(db);
    const p = await updatePayments(db, stand.id, {
      venmo: "@Sunny-Acres",
      cashapp: "$SunnyAcres",
      paypal: "paypal.me/sunny",
      square: "",
      cash: true,
    });
    expect(p).toMatchObject({ venmo: "Sunny-Acres", cashapp: "SunnyAcres", paypal: "sunny" });
    await expect(
      updatePayments(db, stand.id, { square: "https://evil.example.com/pay" }),
    ).rejects.toThrow();
    await expect(
      updatePayments(db, stand.id, { square: "http://square.link/u/abc" }),
    ).rejects.toThrow();
    await expect(
      updatePayments(db, stand.id, { square: "https://square.link/u/abc" }),
    ).resolves.toBeTruthy();
    await expect(updatePayments(db, stand.id, { venmo: "a b" })).rejects.toThrow();
  });

  it("refuses sign colors that are too close", async () => {
    const db = await freshDb();
    const { stand } = await mk(db);
    await expect(
      updateSign(db, stand.id, { title: "Eggs", bg: "#ffffff", fg: "#dddddd" }),
    ).rejects.toThrow(/too close/);
    await expect(
      updateSign(db, stand.id, { title: "Eggs", bg: "#1f4d2b", fg: "#ffffff" }),
    ).resolves.toMatchObject({ title: "Eggs" });
  });
});

describe("products", () => {
  it("adds, edits, hides, reorders, scoped to the stand", async () => {
    const db = await freshDb();
    const { stand } = await mk(db);
    const { stand: other } = await mk(db, "Other");
    const eggs = await addProduct(db, stand.id, { name: "Eggs (dozen)", priceCents: 600 });
    const honey = await addProduct(db, stand.id, { name: "Honey", priceCents: 1200, stock: 5 });
    await updateProduct(db, stand.id, eggs.id, { name: "Eggs (dozen)", priceCents: 650 });
    expect((await listProducts(db, stand.id))[0]!.priceCents).toBe(650);
    await moveProduct(db, stand.id, honey.id, -1);
    expect((await listProducts(db, stand.id)).map((p) => p.name)).toEqual([
      "Honey",
      "Eggs (dozen)",
    ]);
    await setHidden(db, stand.id, eggs.id, true);
    expect(await listProducts(db, stand.id)).toHaveLength(1);
    expect(await listProducts(db, stand.id, true)).toHaveLength(2);
    // Another stand's owner can't touch these.
    await expect(
      updateProduct(db, other.id, honey.id, { name: "Mine", priceCents: 1 }),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(setHidden(db, other.id, honey.id, true)).rejects.toBeInstanceOf(NotFound);
    expect(await listProducts(db, other.id)).toEqual([]);
  });

  it("shows sold out when marked or when tracked stock runs out", () => {
    const base = { id: "x", name: "x", priceCents: 1, note: "", active: true, sortOrder: 1 };
    expect(isSoldOut({ ...base, stock: null, soldOut: false })).toBe(false);
    expect(isSoldOut({ ...base, stock: 0, soldOut: false })).toBe(true);
    expect(isSoldOut({ ...base, stock: 3, soldOut: true })).toBe(true);
  });
});
