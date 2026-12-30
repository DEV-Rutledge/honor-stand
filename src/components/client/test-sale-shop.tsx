"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/money";
import { METHOD_LABEL, type BuyerMethod, type Payments } from "@/lib/payments";
import {
  TEST_CARD_OPTIONS,
  TEST_SALE_CARD_PREVIEW,
  TEST_SALE_DONE,
  TEST_SALE_LABEL,
  testPayInstructions,
} from "@/lib/test-sale";

export type TestSaleItem = {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  soldOut: boolean;
};
export type TestSaleMethod = { method: BuyerMethod; label: string; manualNote: boolean };
type Cart = Record<string, number>;
const MAX_QTY = 50;

export function TestSaleShop({
  items,
  cardReady = false,
  payments,
  methods,
}: {
  items: TestSaleItem[];
  cardReady?: boolean;
  payments: Payments;
  methods: TestSaleMethod[];
}) {
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [cart, setCart] = useState<Cart>({});
  const [sheet, setSheet] = useState(false);
  const [cardPick, setCardPick] = useState<string | null>(null);
  const [chosen, setChosen] = useState<TestSaleMethod | null>(null);
  const [done, setDone] = useState(false);

  const change = (id: string, by: number) => {
    const q = Math.max(0, Math.min(MAX_QTY, (cart[id] ?? 0) + by));
    const next = { ...cart };
    if (q === 0) delete next[id];
    else next[id] = q;
    setCart(next);
  };

  const lines = Object.entries(cart).filter(([id]) => byId.has(id));
  const total = lines.reduce((s, [id, q]) => s + byId.get(id)!.priceCents * q, 0);
  const count = lines.reduce((s, [, q]) => s + q, 0);
  const totalLabel = formatCents(total);
  const offerCard = cardReady && total >= 50;

  function openPay() {
    setSheet(true);
    setCardPick(null);
    setChosen(null);
  }

  function finish() {
    setSheet(false);
    setChosen(null);
    setCardPick(null);
    setCart({});
    setDone(true);
  }

  if (done) {
    return (
      <section
        className="flex flex-col gap-4 rounded-lg border-2 border-primary bg-card p-4"
        data-testid="test-sale-done"
        aria-labelledby="test-sale-done-title"
      >
        <h2 id="test-sale-done-title" className="text-2xl font-semibold">
          {TEST_SALE_LABEL}
        </h2>
        <p className="text-lg">{TEST_SALE_DONE}</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/manage"
            className="inline-flex h-14 items-center justify-center rounded-lg bg-primary px-5 text-base font-medium text-primary-foreground"
          >
            Back to sales
          </Link>
          <Button
            variant="outline"
            className="h-14 text-base"
            onClick={() => setDone(false)}
          >
            Try another test sale
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3 pb-36" aria-label="For sale" data-testid="for-sale">
        {items.map((it) => {
          const q = cart[it.id] ?? 0;
          return (
            <li
              key={it.id}
              data-id={it.id}
              className="flex items-center gap-3 rounded-lg border bg-card p-3"
            >
              <button
                type="button"
                className="min-h-11 min-w-0 flex-1 rounded-md text-left"
                onClick={() => change(it.id, 1)}
              >
                <p className="text-lg font-semibold">{it.name}</p>
                <p className="text-lg">{formatCents(it.priceCents)}</p>
                {it.note && <p className="text-base text-muted-foreground">{it.note}</p>}
                {it.soldOut && (
                  <p className="text-base font-medium text-[#8a1c14]">
                    Marked sold out. Have one in hand? You can still pay for it.
                  </p>
                )}
              </button>
              <div className="flex items-center gap-2">
                {q > 0 && (
                  <>
                    <Button
                      variant="outline"
                      className="size-14 text-2xl"
                      aria-label={`One less ${it.name}`}
                      onClick={() => change(it.id, -1)}
                    >
                      −
                    </Button>
                    <span
                      className="w-8 text-center text-xl font-semibold"
                      aria-label={`${q} ${it.name} in cart`}
                    >
                      {q}
                    </span>
                  </>
                )}
                <Button
                  className="size-14 text-2xl"
                  aria-label={`Add ${it.name}`}
                  onClick={() => change(it.id, 1)}
                >
                  +
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <div
        data-testid="pay-bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card p-4 shadow-lg"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          <p className="text-sm font-medium">{TEST_SALE_LABEL}</p>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-base text-muted-foreground">
                {count === 1 ? "1 item" : `${count} items`}
              </p>
              <p className="text-2xl font-semibold" data-testid="cart-total">
                {totalLabel}
              </p>
            </div>
            <Button
              size="lg"
              className="h-14 px-6 text-base"
              disabled={count === 0}
              onClick={openPay}
            >
              Pay {totalLabel}
            </Button>
          </div>
        </div>
      </div>

      {sheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          role="presentation"
          onClick={() => setSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="test-pay-title"
            data-testid="test-pay-preview"
            className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl"
            style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="test-pay-title" className="text-xl font-semibold">
                {chosen ? "Finish paying" : TEST_SALE_LABEL}
              </h2>
              <Button variant="ghost" className="min-h-11" onClick={() => setSheet(false)}>
                Close
              </Button>
            </div>
            <p className="text-base font-medium">
              {TEST_SALE_LABEL}. This walkthrough does not take payment or save a sale.
            </p>

            {!chosen && (
              <div className="grid gap-3">
                {offerCard &&
                  TEST_CARD_OPTIONS.map((label) => (
                    <Button
                      key={label}
                      variant="outline"
                      className="h-14 text-lg"
                      onClick={() => setCardPick(label)}
                    >
                      {label}
                    </Button>
                  ))}
                {cardPick && (
                  <p role="status" className="text-base font-medium">
                    {TEST_SALE_CARD_PREVIEW} {cardPick} is shown as a preview only.
                  </p>
                )}
                {methods.map((o) => (
                  <Button
                    key={o.method}
                    variant="outline"
                    className="h-14 text-lg"
                    onClick={() => {
                      setChosen(o);
                      setCardPick(null);
                    }}
                  >
                    Pay {totalLabel} with {o.label}
                  </Button>
                ))}
                {methods.length === 0 && !offerCard && (
                  <p>This stand hasn&apos;t set up payment options yet. Please leave cash if you can.</p>
                )}
              </div>
            )}

            {chosen && (
              <div className="flex flex-col gap-3" role="region" aria-label="Finish paying">
                <p className="text-lg">
                  {testPayInstructions(chosen.method, totalLabel, chosen.manualNote)}
                </p>
                {chosen.method !== "cash" && payments[chosen.method] && (
                  <p className="text-base text-muted-foreground">
                    A real checkout would open {METHOD_LABEL[chosen.method]}. This test does not
                    open a payment app.
                  </p>
                )}
                <Button size="lg" className="h-14 text-lg" onClick={finish}>
                  Finish test sale
                </Button>
                <Button
                  variant="link"
                  className="self-start px-0"
                  onClick={() => setChosen(null)}
                >
                  Choose a different way to pay
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
