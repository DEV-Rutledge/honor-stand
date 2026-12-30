import { describe, expect, it } from "vitest";
import {
  TEST_SALE_BANNER,
  TEST_SALE_CARD_PREVIEW,
  TEST_SALE_DONE,
  TEST_SALE_LABEL,
  testPayInstructions,
  testSalePath,
} from "@/lib/test-sale";
import { createInvoice, invoicesForDay } from "@/services/invoices";
import { addProduct } from "@/services/products";
import { dailyTally } from "@/services/tally";
import { salesCsv, summarize } from "@/services/sales";
import { createStand } from "@/services/stands";
import { freshDb } from "./db";

describe("test sale copy", () => {
  it("labels the walkthrough and never uses an invoice number", () => {
    expect(TEST_SALE_LABEL).toBe("Test sale, no charge");
    expect(TEST_SALE_BANNER).toContain("Test sale, no charge");
    expect(TEST_SALE_DONE).toContain("Nothing was saved");
    expect(TEST_SALE_CARD_PREVIEW).toContain("Stripe Checkout is not started");
    expect(testSalePath("oak-hill")).toBe("/s/oak-hill/test");
    expect(testPayInstructions("cash", "$6.00", false)).toContain("TEST");
    expect(testPayInstructions("cash", "$6.00", false)).toContain("Test sale, no charge");
    expect(testPayInstructions("cash", "$6.00", false)).not.toMatch(/#\d/);
    expect(testPayInstructions("venmo", "$6.00", false)).toContain("Test sale, no charge");
    expect(testPayInstructions("cashapp", "$6.00", true)).toContain("TEST");
  });
});

describe("test sales stay out of real records", () => {
  it("does not consume the next invoice number or change the tally", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, {
      name: "Test Sale Farm",
      timeZone: "America/Chicago",
      clientId: "test-sale",
    });
    const eggs = await addProduct(db, stand.id, { name: "Eggs", priceCents: 600, stock: 10 });
    const before = await db.query<{ next_invoice_no: number; stock: number }>(
      `select s.next_invoice_no, p.stock
         from stands s join products p on p.stand_id = s.id
        where s.id = $1 and p.id = $2`,
      [stand.id, eggs.id],
    );
    expect(before[0]).toEqual({ next_invoice_no: 1, stock: 10 });

    const today = new Date().toLocaleDateString("en-CA", { timeZone: stand.timeZone });
    expect(await invoicesForDay(db, stand, today)).toEqual([]);
    expect(dailyTally([]).expectedCents).toBe(0);
    expect(summarize([]).invoices).toBe(0);
    expect(salesCsv([], stand.timeZone)).not.toContain("Eggs");

    const inv = await createInvoice(db, stand, { lines: [{ productId: eggs.id, qty: 1 }] });
    expect(inv.number).toBe(1);
  });
});
