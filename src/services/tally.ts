import type { Invoice } from "./invoices";
import { isUnclaimed } from "./invoices";
import type { CheckoutRow } from "./checkout";

export type TallyFlag = {
  kind:
    | "unclaimed"
    | "unconfirmed"
    | "open_checkout"
    | "amount_mismatch"
    | "paid_after_cancel"
    | "overpaid"
    | "stock_gap"
    | "negative_stock";
  label: string;
  invoiceNumbers: number[];
  productName?: string;
};

export type DailyTally = {
  expectedCents: number;
  receivedCents: number;
  waitingCents: number;
  unclaimedCents: number;
  notReceivedCents: number;
  shortfallCents: number;
  shortfallIfWaitingPaysCents: number;
  taken: { name: string; qty: number }[];
  receivedItems: { name: string; qty: number }[];
  flags: TallyFlag[];
};

const receivedAmount = (inv: Invoice) => inv.paidCents ?? inv.totalCents;

function addItems(into: Map<string, { name: string; qty: number }>, lines: Invoice["lines"]) {
  for (const l of lines) {
    const k = l.name.toLowerCase();
    const it = into.get(k) ?? { name: l.name, qty: 0 };
    it.qty += l.qty;
    into.set(k, it);
  }
}

function itemList(m: Map<string, { name: string; qty: number }>) {
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Daily tally for one local day. Cancelled invoices are left out, matching summarize().
 * `endOfDay` treats every still-open invoice as Unclaimed (used for past days).
 */
export function dailyTally(
  invoices: Invoice[],
  opts: {
    now?: Date;
    endOfDay?: boolean;
    checkouts?: CheckoutRow[];
    stockGaps?: { productName: string; expected: number; counted: number }[];
    negativeStock?: { productName: string; stock: number }[];
  } = {},
): DailyTally {
  const now = opts.now ?? new Date();
  const taken = new Map<string, { name: string; qty: number }>();
  const receivedItems = new Map<string, { name: string; qty: number }>();
  const flags: TallyFlag[] = [];
  const unclaimed: number[] = [];
  const unconfirmed: number[] = [];
  const overpaid: number[] = [];

  let expectedCents = 0;
  let receivedCents = 0;
  let waitingCents = 0;
  let unclaimedCents = 0;
  let notReceivedCents = 0;

  const byId = new Map(invoices.map((i) => [i.id, i]));

  for (const inv of invoices) {
    if (inv.status === "cancelled") continue;
    expectedCents += inv.totalCents;
    addItems(taken, inv.lines);

    const paid = inv.status === "received";
    if (paid) {
      receivedCents += receivedAmount(inv);
      addItems(receivedItems, inv.lines);
      if (receivedAmount(inv) > inv.totalCents) overpaid.push(inv.number);
    } else if (inv.status === "buyer_paid") {
      waitingCents += inv.totalCents;
      unconfirmed.push(inv.number);
    } else if (inv.status === "not_received") {
      notReceivedCents += inv.totalCents;
    } else if (inv.status === "open") {
      const unclaimedNow = opts.endOfDay || isUnclaimed(inv, now);
      if (unclaimedNow) {
        unclaimedCents += inv.totalCents;
        unclaimed.push(inv.number);
      }
    }
  }

  if (unclaimed.length)
    flags.push({
      kind: "unclaimed",
      label: "Unclaimed invoices (nobody paid or said they paid)",
      invoiceNumbers: unclaimed,
    });
  if (unconfirmed.length)
    flags.push({
      kind: "unconfirmed",
      label: "Unconfirmed payments (buyer says paid, you haven't checked yet)",
      invoiceNumbers: unconfirmed,
    });
  if (overpaid.length)
    flags.push({
      kind: "overpaid",
      label: "Received more than the invoice total",
      invoiceNumbers: overpaid,
    });

  const openCheckout: number[] = [];
  const mismatch: number[] = [];
  const afterCancel: number[] = [];
  for (const c of opts.checkouts ?? []) {
    const inv = byId.get(c.invoiceId);
    if (!inv) continue;
    if (c.status === "created" && (inv.status === "open" || inv.status === "buyer_paid"))
      openCheckout.push(inv.number);
    if (c.status === "amount_mismatch") mismatch.push(inv.number);
    if (c.status === "paid_after_cancel") afterCancel.push(inv.number);
  }
  if (openCheckout.length)
    flags.push({
      kind: "open_checkout",
      label: "Card checkout started but not finished",
      invoiceNumbers: [...new Set(openCheckout)],
    });
  if (mismatch.length)
    flags.push({
      kind: "amount_mismatch",
      label: "Card payment amount didn't match the invoice",
      invoiceNumbers: [...new Set(mismatch)],
    });
  if (afterCancel.length)
    flags.push({
      kind: "paid_after_cancel",
      label: "Card payment arrived after the order was cancelled",
      invoiceNumbers: [...new Set(afterCancel)],
    });

  for (const g of opts.stockGaps ?? []) {
    const gap = g.expected - g.counted;
    if (gap !== 0)
      flags.push({
        kind: "stock_gap",
        label: `${g.productName}: counted ${g.counted}, records say ${g.expected} (${gap > 0 ? `${gap} missing` : `${-gap} extra`})`,
        invoiceNumbers: [],
        productName: g.productName,
      });
  }
  for (const n of opts.negativeStock ?? []) {
    flags.push({
      kind: "negative_stock",
      label: `${n.productName}: recorded stock is ${n.stock}`,
      invoiceNumbers: [],
      productName: n.productName,
    });
  }

  return {
    expectedCents,
    receivedCents,
    waitingCents,
    unclaimedCents,
    notReceivedCents,
    shortfallCents: expectedCents - receivedCents,
    shortfallIfWaitingPaysCents: expectedCents - receivedCents - waitingCents,
    taken: itemList(taken),
    receivedItems: itemList(receivedItems),
    flags,
  };
}
