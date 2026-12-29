import { z } from "zod";
import { centsToAmount } from "./money";

export const METHODS = ["venmo", "cashapp", "paypal", "square", "cash", "card"] as const;
export type Method = (typeof METHODS)[number];
/** Methods a buyer can claim on the invoice page. Card is confirmed by Stripe, not by "I paid". */
export const BUYER_METHODS = ["venmo", "cashapp", "paypal", "square", "cash"] as const;
export type BuyerMethod = (typeof BUYER_METHODS)[number];
export const METHOD_LABEL: Record<Method, string> = {
  venmo: "Venmo",
  cashapp: "Cash App",
  paypal: "PayPal",
  square: "Card (Square)",
  cash: "Cash",
  card: "Card",
};

export const SQUARE_HOSTS = ["square.link", "checkout.square.site"];

const squareLink = z
  .string()
  .trim()
  .max(300)
  .refine((u) => {
    try {
      const url = new URL(u);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        SQUARE_HOSTS.includes(url.hostname)
      );
    } catch {
      return false;
    }
  }, "Use the https link Square gives you (square.link or checkout.square.site)");

/** Owner payment settings. Empty string = that option is off. */
export const paymentsSchema = z.object({
  venmo: z
    .string()
    .trim()
    .transform((s) => s.replace(/^@/, ""))
    .refine(
      (s) => s === "" || /^[A-Za-z0-9_-]{5,30}$/.test(s),
      "Venmo usernames are 5–30 letters, numbers, - or _",
    )
    .default(""),
  cashapp: z
    .string()
    .trim()
    .transform((s) => s.replace(/^\$/, ""))
    .refine(
      (s) => s === "" || /^[A-Za-z][A-Za-z0-9]{0,19}$/.test(s),
      "A $Cashtag is a letter then up to 19 letters or numbers",
    )
    .default(""),
  paypal: z
    .string()
    .trim()
    .transform((s) => s.replace(/^(https?:\/\/)?(www\.)?paypal\.me\//i, ""))
    .refine(
      (s) => s === "" || /^[A-Za-z0-9]{1,20}$/.test(s),
      "Your PayPal.Me name is up to 20 letters or numbers",
    )
    .default(""),
  square: z.union([z.literal(""), squareLink]).default(""),
  cash: z.boolean().default(true),
});
export type Payments = z.infer<typeof paymentsSchema>;
export const EMPTY_PAYMENTS: Payments = {
  venmo: "",
  cashapp: "",
  paypal: "",
  square: "",
  cash: true,
};

export function enabledMethods(p: Payments): BuyerMethod[] {
  return BUYER_METHODS.filter((m) => (m === "cash" ? p.cash : p[m] !== ""));
}

/** Venmo's note: "Honor Stand #42: 2 Eggs, 1 Honey". Kept under 200 characters. */
export function paymentNote(invoiceNo: number, lines: { name: string; qty: number }[]): string {
  const head = `Honor Stand #${invoiceNo}`;
  let items = lines.map((l) => `${l.qty} ${l.name}`).join(", ");
  if (head.length + 2 + items.length > 200)
    items = items.slice(0, 200 - head.length - 3).trimEnd() + "…";
  return items ? `${head}: ${items}` : head;
}

/** The link a payment button opens, or null for options with no link (cash). */
export function paymentLink(
  method: Method,
  p: Payments,
  totalCents: number,
  note: string,
): string | null {
  const amount = centsToAmount(totalCents);
  switch (method) {
    case "venmo": {
      if (!p.venmo) return null;
      const q = new URLSearchParams({ txn: "pay", amount, note });
      return `https://venmo.com/u/${encodeURIComponent(p.venmo)}?${q.toString()}`;
    }
    case "cashapp":
      return p.cashapp ? `https://cash.app/$${encodeURIComponent(p.cashapp)}/${amount}` : null;
    case "paypal":
      return p.paypal ? `https://paypal.me/${encodeURIComponent(p.paypal)}/${amount}USD` : null;
    case "square":
      return p.square || null;
    case "cash":
    case "card":
      return null;
  }
}

/** Whether the buyer has to type the invoice number into their payment app themselves. */
export const NEEDS_MANUAL_NOTE: Record<Method, boolean> = {
  venmo: false,
  cashapp: true,
  paypal: true,
  square: true,
  cash: false,
  card: false,
};
