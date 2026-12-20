/** All money is integer cents. */
export const MAX_PRICE_CENTS = 100_000; // $1,000 per item is plenty for a stand

export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** "8", "8.5", "$8.50" → cents, or null. */
export function parsePrice(input: string): number | null {
  const s = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  const [w = "0", f = ""] = s.split(".");
  const cents = Number(w || "0") * 100 + Number(f.padEnd(2, "0") || "0");
  return Number.isSafeInteger(cents) && cents <= MAX_PRICE_CENTS ? cents : null;
}

/** "14.00" for payment links. */
export function centsToAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}
