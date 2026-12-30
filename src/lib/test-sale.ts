/** Owner-only walkthrough of this stand's checkout. Never writes invoices or starts Stripe. */
export const TEST_SALE_LABEL = "Test sale, no charge";
export const TEST_SALE_BANNER =
  "Test sale, no charge. Nothing is saved, no invoice is created, and no payment is taken.";
export const TEST_SALE_DONE =
  "Test sale complete. No charge. Nothing was saved to your sales.";
export const TEST_SALE_CARD_PREVIEW =
  "Test sale, no charge. This is a preview of card pay options. Stripe Checkout is not started.";
export const TEST_SALE_NOTE = "TEST";

export const TEST_CARD_OPTIONS = ["Card", "Apple Pay / Google Pay", "Link"] as const;

export function testSalePath(slug: string): string {
  return `/s/${slug}/test`;
}

/** Same cash/Venmo wording buyers see, marked as a test and with no invoice number. */
export function testPayInstructions(
  method: "venmo" | "cashapp" | "paypal" | "square" | "cash",
  totalLabel: string,
  manualNote: boolean,
): string {
  if (method === "cash") {
    return `Put ${totalLabel} in the box. Exact change helps, since nobody's here to make change. If there's a pen, write ${TEST_SALE_NOTE} on the bill. Test sale, no charge.`;
  }
  if (method === "square") {
    return `On the card page, enter ${totalLabel} and add ${TEST_SALE_NOTE} to the note. Test sale, no charge.`;
  }
  if (manualNote) {
    return `The total is filled in. Please add ${TEST_SALE_NOTE} to the note so the stand can match your payment. Test sale, no charge.`;
  }
  return `${method === "venmo" ? "Venmo" : "The payment app"} should open with the total filled in. Just send it. Test sale, no charge.`;
}
