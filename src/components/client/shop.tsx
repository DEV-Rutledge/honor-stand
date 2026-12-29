"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { call } from "./api";
import { Scanner } from "./scanner";
import { Button } from "@/components/ui/button";

export type ShopItem = {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  soldOut: boolean;
};
type Cart = Record<string, number>;

const money = (c: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(c / 100);
const MAX_QTY = 50;

export function Shop({
  slug,
  items,
  cardReady = false,
  saveCardEnabled = false,
}: {
  slug: string;
  items: ShopItem[];
  cardReady?: boolean;
  saveCardEnabled?: boolean;
}) {
  const router = useRouter();
  const key = `hs-cart:${slug}`;
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [cart, setCart] = useState<Cart>({});
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveCard, setSaveCard] = useState(false);

  const save = useCallback(
    (next: Cart) => {
      setCart(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // private browsing: the cart still works on this page
      }
    },
    [key],
  );

  // Load the cart, then add the item from a scanned label (?i=...) once, and tidy the URL.
  useEffect(() => {
    let stored: Cart = {};
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "{}") as unknown;
      if (raw && typeof raw === "object") {
        for (const [id, q] of Object.entries(raw as Record<string, unknown>)) {
          if (byId.has(id) && typeof q === "number" && q > 0)
            stored[id] = Math.min(MAX_QTY, Math.floor(q));
        }
      }
    } catch {
      stored = {};
    }
    const url = new URL(window.location.href);
    const add = url.searchParams.get("i");
    let msg: string | null = null;
    if (add && byId.has(add)) {
      stored = { ...stored, [add]: Math.min(MAX_QTY, (stored[add] ?? 0) + 1) };
      msg = `Added ${byId.get(add)!.name}`;
    } else if (add) msg = "That label isn't for sale here anymore.";
    if (add) {
      url.searchParams.delete("i");
      history.replaceState(null, "", url.pathname + url.search);
    }
    Promise.resolve().then(() => {
      save(stored);
      setToast(msg);
      setLoaded(true);
    });
  }, [byId, key, save]);

  const change = (id: string, by: number) => {
    const q = Math.max(0, Math.min(MAX_QTY, (cart[id] ?? 0) + by));
    const next = { ...cart };
    if (q === 0) delete next[id];
    else next[id] = q;
    save(next);
  };

  const onCode = useCallback(
    (text: string) => {
      try {
        const u = new URL(text);
        const id = u.searchParams.get("i");
        if (u.origin !== window.location.origin || u.pathname !== `/s/${slug}` || !id) {
          setToast("That code isn't a label from this stand.");
          return;
        }
        const item = byId.get(id);
        if (!item) return setToast("That label isn't for sale here anymore.");
        setCart((c) => {
          const next = { ...c, [id]: Math.min(MAX_QTY, (c[id] ?? 0) + 1) };
          try {
            localStorage.setItem(key, JSON.stringify(next));
          } catch {}
          return next;
        });
        setToast(`Added ${item.name}`);
        navigator.vibrate?.(30);
      } catch {
        setToast("That code isn't a label from this stand.");
      }
    },
    [byId, key, slug],
  );

  const lines = Object.entries(cart).filter(([id]) => byId.has(id));
  const total = lines.reduce((s, [id, q]) => s + byId.get(id)!.priceCents * q, 0);
  const count = lines.reduce((s, [, q]) => s + q, 0);

  const cartBody = () => ({
    lines: lines.map(([productId, qty]) => ({ productId, qty })),
  });

  async function checkout() {
    setBusy(true);
    setError(null);
    const r = await call<{ token: string }>(`/api/s/${slug}/invoices`, "POST", cartBody());
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    save({});
    router.push(`/i/${r.data.token}`);
  }

  async function payCard() {
    setBusy(true);
    setError(null);
    const r = await call<{ token: string; url: string }>(`/api/s/${slug}/pay`, "POST", {
      ...cartBody(),
      saveCard,
    });
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    save({});
    window.location.assign(r.data.url);
  }

  const offerCard = cardReady && total >= 50;

  return (
    <div className="flex flex-col gap-4 pb-40">
      <Button
        size="lg"
        variant="outline"
        className="h-14 text-base"
        onClick={() => setScanning(true)}
      >
        Scan an item label
      </Button>
      {toast && (
        <p role="status" className="rounded-md border bg-card px-3 py-2 font-medium">
          {toast}
        </p>
      )}
      <ul className="flex flex-col gap-3" aria-label="For sale">
        {items.map((it) => {
          const q = cart[it.id] ?? 0;
          return (
            <li
              key={it.id}
              data-id={it.id}
              className="flex items-center gap-3 rounded-lg border bg-card p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold">{it.name}</p>
                <p className="text-lg">{money(it.priceCents)}</p>
                {it.note && <p className="text-sm text-muted-foreground">{it.note}</p>}
                {it.soldOut && (
                  <p className="text-sm font-medium text-[#8a1c14]">
                    Marked sold out. Have one in hand? You can still pay for it.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1">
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

      {loaded && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card p-4 shadow-lg">
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            {offerCard && saveCardEnabled && (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={saveCard}
                  onChange={(e) => setSaveCard(e.target.checked)}
                />
                Save my card for next time
              </label>
            )}
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">
                  {count === 1 ? "1 item" : `${count} items`}
                </p>
                <p className="text-2xl font-semibold" data-testid="cart-total">
                  {money(total)}
                </p>
              </div>
              <Button
                size="lg"
                className="h-14 px-6 text-base"
                disabled={count === 0 || busy}
                onClick={offerCard ? payCard : checkout}
              >
                {busy ? "One moment…" : offerCard ? `Pay ${money(total)}` : "Check out"}
              </Button>
            </div>
            {offerCard && (
              <Button
                variant="outline"
                className="h-14 w-full text-base"
                disabled={count === 0 || busy}
                onClick={checkout}
              >
                I&apos;ll pay another way
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="mx-auto mt-2 max-w-3xl font-medium text-[#8a1c14]">
              {error}
            </p>
          )}
        </div>
      )}
      {scanning && <Scanner onCode={onCode} onClose={() => setScanning(false)} />}
    </div>
  );
}
