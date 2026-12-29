import { describe, expect, it } from "vitest";
import {
  buyerCancel,
  buyerPaid,
  createInvoice,
  invoiceByToken,
  invoicesBetween,
  invoicesForDay,
  isUnclaimed,
  needsChecking,
  ownerSetStatus,
} from "@/services/invoices";
import { addProduct, listProducts, NotFound, updateProduct } from "@/services/products";
import { salesCsv, summarize } from "@/services/sales";
import { createStand, updatePayments } from "@/services/stands";
import { freshDb } from "./db";

async function setup() {
  const db = await freshDb();
  const { stand } = await createStand(db, {
    name: "Sunny Acres",
    timeZone: "America/Chicago",
    clientId: "a",
  });
  const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 10 });
  const honey = await addProduct(db, stand.id, { name: "Honey", priceCents: 1200 });
  const payments = await updatePayments(db, stand.id, {
    venmo: "sunny-acres",
    cashapp: "",
    paypal: "",
    square: "",
    cash: true,
  });
  return { db, stand, eggs, honey, payments };
}

describe("invoices", () => {
  it("numbers invoices per stand and prices them from the database", async () => {
    const { db, stand, eggs, honey } = await setup();
    const { stand: other } = await createStand(db, {
      name: "Other",
      timeZone: "UTC",
      clientId: "b",
    });
    const otherEggs = await addProduct(db, other.id, { name: "Eggs", priceCents: 500 });

    const a = await createInvoice(db, stand, {
      lines: [
        { productId: eggs.id, qty: 2, priceCents: 1 },
        { productId: honey.id, qty: 1 },
      ],
    });
    const b = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    const c = await createInvoice(db, other, { lines: [{ productId: otherEggs.id, qty: 1 }] });
    expect([a.number, b.number, c.number]).toEqual([1, 2, 1]);
    expect(a.totalCents).toBe(2 * 600 + 1200); // the client's "priceCents: 1" was ignored
    expect(a.lines.map((l) => [l.name, l.qty, l.unitCents])).toEqual([
      ["Eggs", 2, 600],
      ["Honey", 1, 1200],
    ]);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });

  it("refuses another stand's products and empty carts", async () => {
    const { db, stand } = await setup();
    const { stand: other } = await createStand(db, {
      name: "Other",
      timeZone: "UTC",
      clientId: "b",
    });
    const theirs = await addProduct(db, other.id, { name: "Jam", priceCents: 700 });
    await expect(
      createInvoice(db, stand, { lines: [{ productId: theirs.id, qty: 1 }] }),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(createInvoice(db, stand, { lines: [] })).rejects.toThrow();
  });

  it("keeps the price at checkout even after the owner changes it", async () => {
    const { db, stand, eggs } = await setup();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    await updateProduct(db, stand.id, eggs.id, { name: "Eggs", priceCents: 700, stock: 9 });
    expect((await invoiceByToken(db, inv.token))!.invoice.totalCents).toBe(600);
  });

  it("lowers stock at checkout and restores it on cancel", async () => {
    const { db, stand, eggs } = await setup();
    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 3 }] });
    expect((await listProducts(db, stand.id)).find((p) => p.id === eggs.id)!.stock).toBe(7);
    await buyerCancel(db, inv.token);
    expect((await listProducts(db, stand.id)).find((p) => p.id === eggs.id)!.stock).toBe(10);
    await expect(buyerCancel(db, inv.token)).rejects.toBeInstanceOf(NotFound);
  });

  it("lets buyers say they paid with an enabled option, and owners settle", async () => {
    const { db, stand, honey, payments } = await setup();
    const inv = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    await expect(buyerPaid(db, inv.token, "paypal", payments)).rejects.toThrow(/isn't available/);
    await buyerPaid(db, inv.token, "venmo", payments);
    let got = (await invoiceByToken(db, inv.token))!.invoice;
    expect(got).toMatchObject({ status: "buyer_paid", method: "venmo" });
    expect(got.buyerPaidAt).toBeInstanceOf(Date);
    expect((await needsChecking(db, stand.id)).map((i) => i.number)).toEqual([1]);

    await ownerSetStatus(db, stand.id, inv.id, "received");
    got = (await invoiceByToken(db, inv.token))!.invoice;
    expect(got.status).toBe("received");
    await expect(buyerPaid(db, inv.token, "cash", payments)).rejects.toBeInstanceOf(NotFound);
    expect(await needsChecking(db, stand.id)).toEqual([]);
  });

  it("won't let another stand's owner settle this invoice", async () => {
    const { db, stand, honey } = await setup();
    const { stand: other } = await createStand(db, {
      name: "Other",
      timeZone: "UTC",
      clientId: "b",
    });
    const inv = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    await expect(ownerSetStatus(db, other.id, inv.id, "received")).rejects.toBeInstanceOf(NotFound);
  });

  it("flags open invoices as unclaimed after two hours", async () => {
    const { db, stand, honey } = await setup();
    const inv = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    const later = new Date(inv.createdAt.getTime() + 3 * 3600_000);
    expect(isUnclaimed(inv, later)).toBe(true);
    expect((await needsChecking(db, stand.id, later)).map((i) => i.number)).toEqual([1]);
    expect(await needsChecking(db, stand.id, inv.createdAt)).toEqual([]);
  });

  it("finds invoices by the stand's local day, and rejects bad tokens", async () => {
    const { db, stand, honey } = await setup();
    await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: stand.timeZone }).format(new Date());
    expect(await invoicesForDay(db, stand, today)).toHaveLength(1);
    expect(await invoicesForDay(db, stand, "2000-01-01")).toHaveLength(0);
    expect(await invoicesBetween(db, stand, "2000-01-01", today)).toHaveLength(1);
    expect(await invoiceByToken(db, "x")).toBeNull();
    expect(await invoiceByToken(db, "a".repeat(32))).toBeNull();
  });

  it("limits invoices per stand per minute", async () => {
    const { db, stand, honey } = await setup();
    for (let i = 0; i < 20; i++)
      await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    await expect(
      createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] }),
    ).rejects.toThrow(/busy/);
  });
});

describe("sales log", () => {
  it("summarizes what left the stand, what was received, by method and item", async () => {
    const { db, stand, eggs, honey, payments } = await setup();
    const a = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 2 }] });
    const b = await createInvoice(db, stand, {
      lines: [
        { productId: honey.id, qty: 1 },
        { productId: eggs.id, qty: 1 },
      ],
    });
    const c = await createInvoice(db, stand, { lines: [{ productId: honey.id, qty: 1 }] });
    await buyerPaid(db, a.token, "venmo", payments);
    await ownerSetStatus(db, stand.id, a.id, "received");
    await buyerPaid(db, b.token, "cash", payments);
    await buyerCancel(db, c.token);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: stand.timeZone }).format(new Date());
    const s = summarize(await invoicesForDay(db, stand, today));
    expect(s).toMatchObject({
      invoices: 2,
      checkedOutCents: 1200 + 1800,
      receivedCents: 1200,
      awaitingCents: 1800,
      notReceivedCents: 0,
    });
    expect(s.byMethod.venmo).toBe(1200);
    expect(s.byMethod.cash).toBe(1800);
    expect(s.items).toEqual([
      { name: "Eggs", qty: 3, cents: 1800 },
      { name: "Honey", qty: 1, cents: 1200 },
    ]);
  });

  it("exports one CSV row per line item and defuses formulas", async () => {
    const { db, stand } = await setup();
    const p = await addProduct(db, stand.id, { name: "=SUM(A1)", priceCents: 100 });
    await createInvoice(db, stand, { lines: [{ productId: p.id, qty: 2 }] });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: stand.timeZone }).format(new Date());
    const csv = salesCsv(await invoicesForDay(db, stand, today), stand.timeZone);
    const [head, line] = csv.trimEnd().split("\r\n");
    expect(head).toBe(
      "invoice,date_time,status,method,item,qty,unit_price,line_total,invoice_total,confirmed_by,paid_amount",
    );
    expect(line).toMatch(
      /^1,\d{4}-\d{2}-\d{2} \d{2}:\d{2},open,,'=SUM\(A1\),2,1\.00,2\.00,2\.00,,$/,
    );
  });
});
