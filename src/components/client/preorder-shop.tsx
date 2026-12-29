"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/money";
import { formatWindow } from "@/lib/preorder-time";

export type ShopPreorderItem = {
  id: string;
  name: string;
  note: string;
  priceType: "fixed" | "deposit";
  priceCents: number;
  left: number;
  perOrderLimit: number;
  cutoffAt: string | null;
  windows: {
    id: string;
    startsAt: string;
    endsAt: string;
    place: string;
    placesLeft: number;
    full: boolean;
    pastCutoff: boolean;
  }[];
};

export function PreorderShop({
  slug,
  items,
  cancelNote,
  timeZone,
}: {
  slug: string;
  items: ShopPreorderItem[];
  cancelNote: string;
  timeZone: string;
}) {
  const [picked, setPicked] = useState<ShopPreorderItem | null>(null);
  const [qty, setQty] = useState(1);
  const [windowId, setWindowId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!picked) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/s/${slug}/preorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: picked.id,
          qty,
          windowId,
          buyerName: String(f.get("name")),
          buyerEmail: String(f.get("email")),
          buyerPhone: String(f.get("phone") || ""),
          buyerNote: String(f.get("note") || ""),
        }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error ?? "Couldn't start checkout");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("No connection. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!picked) {
    return (
      <ul className="flex flex-col gap-3" aria-label="Preorder items">
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              className="flex min-h-14 w-full flex-col items-start rounded-lg border bg-card px-4 py-3 text-left"
              onClick={() => {
                setPicked(it);
                setQty(1);
                const open = it.windows.find((w) => !w.full && !w.pastCutoff);
                setWindowId(open?.id ?? "");
              }}
            >
              <span className="text-lg font-semibold">{it.name}</span>
              <span className="text-sm text-muted-foreground">
                {it.priceType === "deposit"
                  ? `${formatCents(it.priceCents)} deposit, balance later`
                  : `${formatCents(it.priceCents)} each`}
                {` · ${it.left} left`}
              </span>
              {it.note && <span className="text-sm">{it.note}</span>}
            </button>
          </li>
        ))}
      </ul>
    );
  }

  const due = picked.priceCents * qty;
  return (
    <form className="flex flex-col gap-3" onSubmit={pay}>
      <button type="button" className="self-start text-primary underline" onClick={() => setPicked(null)}>
        All preorder items
      </button>
      <h2 className="text-xl font-semibold">{picked.name}</h2>
      <label className="text-sm font-medium" htmlFor="pre-qty">
        Quantity
      </label>
      <input
        id="pre-qty"
        type="number"
        min={1}
        max={Math.min(picked.left, picked.perOrderLimit)}
        value={qty}
        onChange={(e) => setQty(Number(e.target.value))}
        className="min-h-11 rounded-md border px-3"
      />
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Pickup window</legend>
        {picked.windows.map((w) => {
          const shown = formatWindow(new Date(w.startsAt), new Date(w.endsAt), timeZone);
          const disabled = w.full || w.pastCutoff;
          return (
            <label key={w.id} className={`flex min-h-11 items-center gap-2 ${disabled ? "opacity-50" : ""}`}>
              <input
                type="radio"
                name="window"
                disabled={disabled}
                checked={windowId === w.id}
                onChange={() => setWindowId(w.id)}
              />
              {shown.day} {shown.range} · {w.place}
              {w.full ? " · full" : ""}
            </label>
          );
        })}
      </fieldset>
      <label className="text-sm font-medium" htmlFor="pre-name">
        Your name
      </label>
      <input id="pre-name" name="name" required className="min-h-11 rounded-md border px-3" />
      <label className="text-sm font-medium" htmlFor="pre-email">
        Email
      </label>
      <input id="pre-email" name="email" type="email" required className="min-h-11 rounded-md border px-3" />
      <label className="text-sm font-medium" htmlFor="pre-phone">
        Phone (optional)
      </label>
      <input id="pre-phone" name="phone" className="min-h-11 rounded-md border px-3" />
      <label className="text-sm font-medium" htmlFor="pre-note">
        Note to the farmer (optional)
      </label>
      <input id="pre-note" name="note" className="min-h-11 rounded-md border px-3" />
      {cancelNote && <p className="text-sm text-muted-foreground">{cancelNote}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 border-t bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button type="submit" disabled={busy || !windowId} className="h-14 w-full text-lg">
          {picked.priceType === "deposit" ? `Pay ${formatCents(due)} deposit` : `Pay ${formatCents(due)}`}
        </Button>
      </div>
    </form>
  );
}
