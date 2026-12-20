"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { Button } from "@/components/ui/button";

type Method = "venmo" | "cashapp" | "paypal" | "square" | "cash";
export type PayOption = { method: Method; label: string; link: string | null; manualNote: boolean };

const DONE_LABEL: Record<Method, string> = {
  venmo: "I paid with Venmo",
  cashapp: "I paid with Cash App",
  paypal: "I paid with PayPal",
  square: "I paid by card",
  cash: "I put cash in the box",
};

/** Buyer picks how to pay; the payment app opens with the total; then they confirm here. */
export function Pay({
  token,
  number,
  total,
  options,
}: {
  token: string;
  number: number;
  total: string;
  options: PayOption[];
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<PayOption | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function post(body: unknown) {
    setBusy(true);
    const r = await call(`/api/i/${token}`, "POST", body);
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(r.error);
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">How do you want to pay?</h2>
      <div className="grid gap-3">
        {options.map((o) =>
          o.link ? (
            <a
              key={o.method}
              href={o.link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setChosen(o)}
              className={`flex min-h-14 items-center justify-center rounded-lg px-4 text-lg font-semibold ${
                chosen?.method === o.method
                  ? "bg-primary text-primary-foreground"
                  : "border-2 border-primary text-primary"
              }`}
            >
              Pay {total} with {o.label}
            </a>
          ) : (
            <Button
              key={o.method}
              variant={chosen?.method === o.method ? "default" : "outline"}
              className="h-14 text-lg"
              onClick={() => setChosen(o)}
            >
              Pay {total} with {o.label}
            </Button>
          ),
        )}
      </div>

      {chosen && (
        <div
          className="flex flex-col gap-3 rounded-lg border-2 border-primary bg-card p-4"
          role="region"
          aria-label="Finish paying"
        >
          {chosen.method === "cash" ? (
            <p className="text-lg">
              Put <strong>{total}</strong> in the box. Exact change helps, since nobody&apos;s here
              to make change. If there&apos;s a pen, write <strong>#{number}</strong> on the bill.
            </p>
          ) : chosen.method === "square" ? (
            <p className="text-lg">
              On the card page, enter <strong>{total}</strong> and add <strong>#{number}</strong> to
              the note.
            </p>
          ) : chosen.manualNote ? (
            <p className="text-lg">
              The total is filled in. Please add <strong>#{number}</strong> to the note so the stand
              can match your payment.
            </p>
          ) : (
            <p className="text-lg">
              The total and your invoice number are filled in. Just send it.
            </p>
          )}
          <Button
            size="lg"
            className="h-14 text-lg"
            disabled={busy}
            onClick={() => post({ action: "paid", method: chosen.method })}
          >
            {DONE_LABEL[chosen.method]}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
      <Button
        variant="link"
        className="self-start px-0"
        disabled={busy}
        onClick={() => post({ action: "cancel" })}
      >
        I changed my mind (cancel this order)
      </Button>
    </div>
  );
}
