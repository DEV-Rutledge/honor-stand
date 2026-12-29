"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { call } from "./api";
import { card, input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";

type Payments = { venmo: string; cashapp: string; paypal: string; square: string; cash: boolean };

const TEST: Record<"venmo" | "cashapp" | "paypal", (h: string) => string> = {
  venmo: (h) =>
    `https://venmo.com/u/${encodeURIComponent(h.replace(/^@/, ""))}?txn=pay&amount=1.00&note=${encodeURIComponent("Honor Stand test")}`,
  cashapp: (h) => `https://cash.app/$${encodeURIComponent(h.replace(/^\$/, ""))}/1.00`,
  paypal: (h) =>
    `https://paypal.me/${encodeURIComponent(h.replace(/^(https?:\/\/)?(www\.)?paypal\.me\//i, ""))}/1.00USD`,
};

export function PaymentsForm({
  initial,
  compact = false,
}: {
  initial: Payments;
  compact?: boolean;
}) {
  const [more, setMore] = useState(!compact);
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const r = await call<Payments>("/api/manage/payments", "PUT", p);
    if (r.ok) {
      setP(r.data);
      setMsg({ ok: true, text: "Saved. Buyers see these options at checkout." });
      router.refresh();
    } else setMsg({ ok: false, text: r.error });
  }

  const field = (key: "venmo" | "cashapp" | "paypal", name: string, ph: string, hint: string) => (
    <div className={card}>
      <label className={label} htmlFor={key}>
        {name}
      </label>
      <input
        id={key}
        className={input}
        value={p[key]}
        onChange={(e) => setP({ ...p, [key]: e.target.value })}
        placeholder={ph}
        autoComplete="off"
      />
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      {p[key] && (
        <a
          className="mt-1 inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4"
          href={TEST[key](p[key])}
          target="_blank"
          rel="noopener noreferrer"
        >
          Test this link with $1.00
        </a>
      )}
    </div>
  );

  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      {field(
        "venmo",
        "Venmo username",
        "@sunny-acres",
        "Buyers' Venmo opens with the total and the invoice number filled in. Use a business profile for the lowest fee.",
      )}
      {compact && !more && (
        <Button type="button" variant="outline" className="self-start" onClick={() => setMore(true)}>
          More options
        </Button>
      )}
      {more && (
        <>
          {field(
            "cashapp",
            "Cash App $Cashtag",
            "$SunnyAcres",
            "Cash App opens with the total filled in; buyers add the invoice number to the note.",
          )}
          {field(
            "paypal",
            "PayPal.Me name",
            "sunnyacres",
            "PayPal opens with the total filled in; buyers add the invoice number to the note.",
          )}
          <div className={card}>
            <label className={label} htmlFor="square">
              Square payment link (card payments)
            </label>
            <input
              id="square"
              className={input}
              value={p.square}
              onChange={(e) => setP({ ...p, square: e.target.value })}
              placeholder="https://square.link/u/…"
              autoComplete="off"
            />
            <p className="mt-1 text-sm text-muted-foreground">
              In Square, create a payment link with &quot;Collect a payment&quot; and turn on
              &quot;Allow buyer to enter amount&quot;. Honor Stand shows buyers the total to enter.
            </p>
          </div>
        </>
      )}
      <label className={`${card} flex min-h-11 items-center gap-3`}>
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={p.cash}
          onChange={(e) => setP({ ...p, cash: e.target.checked })}
        />
        Accept cash (buyers see the total and their invoice number)
      </label>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`font-medium ${msg.ok ? "text-foreground" : "text-[#8a1c14]"}`}
        >
          {msg.text}
        </p>
      )}
      <Button type="submit" size="lg" className="self-start">
        Save payment options
      </Button>
    </form>
  );
}
