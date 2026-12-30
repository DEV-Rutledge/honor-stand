"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { METHOD_LABEL, type BuyerMethod, type Payments } from "@/lib/payments";
import {
  TEST_CARD_OPTIONS,
  TEST_SALE_CARD_PREVIEW,
  TEST_SALE_LABEL,
  testPayInstructions,
} from "@/lib/test-sale";

export type TestSaleMethod = { method: BuyerMethod; label: string; manualNote: boolean };

/** Test-sale pay sheet. Never creates an invoice or opens Stripe. */
export function TestSalePaySheet({
  totalLabel,
  cardReady = false,
  payments,
  methods,
  onClose,
  onDone,
}: {
  totalLabel: string;
  cardReady?: boolean;
  payments: Payments;
  methods: TestSaleMethod[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [cardPick, setCardPick] = useState<string | null>(null);
  const [chosen, setChosen] = useState<TestSaleMethod | null>(null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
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
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Close
          </Button>
        </div>
        <p className="text-base font-medium">
          {TEST_SALE_LABEL}. This walkthrough does not take payment or save a sale.
        </p>

        {!chosen && (
          <div className="grid gap-3">
            {cardReady &&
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
            {methods.length === 0 && !cardReady && (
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
                A real checkout would open {METHOD_LABEL[chosen.method]}. This test does not open a
                payment app.
              </p>
            )}
            <Button size="lg" className="h-14 text-lg" onClick={onDone}>
              Finish test sale
            </Button>
            <Button variant="link" className="self-start px-0" onClick={() => setChosen(null)}>
              Choose a different way to pay
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
