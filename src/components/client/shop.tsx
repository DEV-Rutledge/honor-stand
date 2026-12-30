"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { call } from "./api";
import { PreorderShop, type ShopPreorderItem } from "./preorder-shop";
import { Scanner } from "./scanner";
import { TestSalePaySheet } from "./test-sale-shop";
import { SectionGrid } from "@/components/section-tile";
import { Button } from "@/components/ui/button";
import {
  METHOD_LABEL,
  paymentLink,
  paymentNote,
  type BuyerMethod,
  type Payments,
} from "@/lib/payments";
import { COMPLIANCE_ACK_TEXT } from "@/lib/preorder-flag";
import {
  groupStandSections,
  isRegulatedStandSection,
  parseSectionParam,
  preorderSectionKey,
  resolveSection,
  shouldSkipSections,
} from "@/lib/stand-sections";

export type ShopItem = {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  soldOut: boolean;
  category?: string | null;
  categoryLabel?: string | null;
  photoVersion?: string | null;
};
export type ShopMethod = { method: BuyerMethod; label: string; manualNote: boolean };
type Cart = Record<string, number>;

const money = (c: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(c / 100);
const MAX_QTY = 50;

const DONE_LABEL: Record<BuyerMethod, string> = {
  venmo: "I paid by Venmo",
  cashapp: "I paid with Cash App",
  paypal: "I paid with PayPal",
  square: "I paid by card",
  cash: "I left cash in the box",
};

export function Shop({
  slug,
  items,
  cardReady = false,
  saveCardEnabled = false,
  payments,
  methods,
  demo = false,
  testSale = false,
  shopPath,
  initialSection = null,
  preorderItems = [],
  preorderCancelNote = "",
  timeZone = "America/Chicago",
  footer,
}: {
  slug: string;
  items: ShopItem[];
  cardReady?: boolean;
  saveCardEnabled?: boolean;
  payments: Payments;
  methods: ShopMethod[];
  demo?: boolean;
  testSale?: boolean;
  shopPath?: string;
  initialSection?: string | null;
  preorderItems?: (ShopPreorderItem & { category: string })[];
  preorderCancelNote?: string;
  timeZone?: string;
  footer?: ReactNode;
}) {
  const router = useRouter();
  const path = shopPath ?? `/s/${slug}`;
  const key = testSale ? `hs-test-cart:${slug}` : `hs-cart:${slug}`;
  const invKey = `hs-invoice:${slug}`;
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [cart, setCart] = useState<Cart>({});
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveCard, setSaveCard] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [demoPreview, setDemoPreview] = useState(false);
  const [demoPick, setDemoPick] = useState<string | null>(null);
  const [testPreview, setTestPreview] = useState(false);
  const [testDone, setTestDone] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(initialSection);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const [invoice, setInvoice] = useState<{ token: string; number: number } | null>(null);
  const [chosen, setChosen] = useState<ShopMethod | null>(null);
  const retryRef = useRef<(() => void) | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const addedId = useRef<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(0);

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
    const hash = url.hash.replace(/^#/, "");
    const fromHash = parseSectionParam(hash.startsWith("section=") ? hash.slice(8) : hash);
    const fromQuery = parseSectionParam(url.searchParams.get("section"));
    const add = url.searchParams.get("i");
    let msg: string | null = null;
    let nextSection = fromQuery ?? fromHash;
    if (add && byId.has(add)) {
      stored = { ...stored, [add]: Math.min(MAX_QTY, (stored[add] ?? 0) + 1) };
      msg = `Added ${byId.get(add)!.name} to your cart`;
      addedId.current = add;
      if (!shouldSkipSections(items)) nextSection = resolveSection(byId.get(add)!).key;
    } else if (add) msg = "That label isn't for sale here anymore.";
    if (add) {
      url.searchParams.delete("i");
      history.replaceState(null, "", url.pathname + url.search);
    }
    let held: { token: string; number: number } | null = null;
    if (!testSale) {
      try {
        const rawInv = JSON.parse(sessionStorage.getItem(invKey) ?? "null") as unknown;
        if (
          rawInv &&
          typeof rawInv === "object" &&
          typeof (rawInv as { token?: unknown }).token === "string" &&
          typeof (rawInv as { number?: unknown }).number === "number"
        ) {
          held = rawInv as { token: string; number: number };
        }
      } catch {
        held = null;
      }
    }
    Promise.resolve().then(() => {
      save(stored);
      setInvoice(held);
      setToast(msg);
      if (nextSection) setOpenSection(nextSection);
      setLoaded(true);
    });
  }, [byId, invKey, items, key, save, testSale]);

  useEffect(() => {
    if (!loaded || !addedId.current) return;
    const el = document.querySelector(`[data-id="${addedId.current}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    addedId.current = null;
  }, [loaded]);

  useEffect(() => {
    const onPop = () => {
      const url = new URL(window.location.href);
      setOpenSection(parseSectionParam(url.searchParams.get("section")));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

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
        if (
          u.origin !== window.location.origin ||
          (u.pathname !== `/s/${slug}` && u.pathname !== path) ||
          !id
        ) {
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
        setToast(`Added ${item.name} to your cart`);
        navigator.vibrate?.(30);
      } catch {
        setToast("That code isn't a label from this stand.");
      }
    },
    [byId, key, path, slug],
  );

  const lines = Object.entries(cart).filter(([id]) => byId.has(id));
  const total = lines.reduce((s, [id, q]) => s + byId.get(id)!.priceCents * q, 0);
  const count = lines.reduce((s, [, q]) => s + q, 0);

  const cartBody = () => ({
    lines: lines.map(([productId, qty]) => ({ productId, qty })),
  });

  function fail(message: string, retry: () => void) {
    setBusy(false);
    setError(message);
    retryRef.current = retry;
    setCanRetry(true);
  }

  async function payCard() {
    setBusy(true);
    setError(null);
    retryRef.current = null;
    setCanRetry(false);
    const r = await call<{ token: string; url: string }>(`/api/s/${slug}/pay`, "POST", {
      ...cartBody(),
      saveCard,
    });
    if (!r.ok) return fail(r.error, () => void payCard());
    save({});
    window.location.assign(r.data.url);
  }

  async function ensureInvoice() {
    if (invoice) return invoice;
    try {
      const held = JSON.parse(sessionStorage.getItem(invKey) ?? "null") as {
        token?: unknown;
        number?: unknown;
      } | null;
      if (held && typeof held.token === "string" && typeof held.number === "number") {
        const restored = { token: held.token, number: held.number };
        setInvoice(restored);
        return restored;
      }
    } catch {
      // ignore a bad stored invoice and create a new one
    }
    const r = await call<{ token: string; number: number }>(
      `/api/s/${slug}/invoices`,
      "POST",
      cartBody(),
    );
    if (!r.ok) throw new Error(r.error);
    setInvoice(r.data);
    try {
      sessionStorage.setItem(invKey, JSON.stringify(r.data));
    } catch {}
    return r.data;
  }

  async function choose(method: ShopMethod) {
    setBusy(true);
    setError(null);
    retryRef.current = null;
    setCanRetry(false);
    try {
      const inv = await ensureInvoice();
      setChosen(method);
      setBusy(false);
      const link = paymentLink(
        method.method,
        payments,
        total,
        paymentNote(
          inv.number,
          lines.map(([id, qty]) => ({ name: byId.get(id)!.name, qty })),
        ),
      );
      if (link) window.open(link, "_blank", "noopener,noreferrer");
    } catch (e) {
      fail(e instanceof Error ? e.message : "No connection. Check your signal and try again.", () =>
        void choose(method),
      );
    }
  }

  async function openSheet() {
    setSheet(true);
    setError(null);
    setBusy(true);
    retryRef.current = null;
    setCanRetry(false);
    try {
      await ensureInvoice();
      setBusy(false);
      if (methods.length === 1) {
        await choose(methods[0]!);
        return;
      }
      setChosen(null);
    } catch (e) {
      fail(e instanceof Error ? e.message : "No connection. Check your signal and try again.", () =>
        void openSheet(),
      );
    }
  }

  async function confirmPaid() {
    if (!invoice || !chosen) return;
    setBusy(true);
    setError(null);
    retryRef.current = null;
    setCanRetry(false);
    const r = await call(`/api/i/${invoice.token}`, "POST", {
      action: "paid",
      method: chosen.method,
    });
    if (!r.ok) return fail(r.error, () => void confirmPaid());
    save({});
    try {
      sessionStorage.removeItem(invKey);
    } catch {}
    router.push(`/i/${invoice.token}`);
  }

  const offerCard = cardReady && total >= 50 && !demo && !testSale;
  const totalLabel = money(total);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const sync = () => setBarHeight(el.getBoundingClientRect().height);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [offerCard, saveCardEnabled, demoPreview]);
  const skipSections = shouldSkipSections(items);
  const sections = groupStandSections(items);
  const activeSection =
    !skipSections && openSection ? sections.find((s) => s.key === openSection) ?? null : null;
  const visibleItems = activeSection ? activeSection.items : skipSections ? items : [];
  const sectionPreorders = activeSection
    ? preorderItems.filter((p) => preorderSectionKey(p.category) === activeSection.key)
    : skipSections
      ? preorderItems
      : [];
  const showRegulated =
    (activeSection && isRegulatedStandSection(activeSection.key)) ||
    sectionPreorders.some((p) => p.category === "meat" || p.category === "poultry" || p.category === "dairy");

  useEffect(() => {
    if (activeSection) sectionHeading.current?.focus();
  }, [activeSection]);

  void barHeight;

  if (testSale && testDone) {
    return (
      <section
        className="flex flex-col gap-4 rounded-lg border-2 border-primary bg-card p-4"
        data-testid="test-sale-done"
        aria-labelledby="test-sale-done-title"
      >
        <h2 id="test-sale-done-title" className="text-2xl font-semibold">
          Test sale, no charge
        </h2>
        <p className="text-lg">Test sale complete. No charge. Nothing was saved to your sales.</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a
            href="/manage"
            className="inline-flex h-14 items-center justify-center rounded-lg bg-primary px-5 text-base font-medium text-primary-foreground"
          >
            Back to sales
          </a>
          <Button
            variant="outline"
            className="h-14 text-base"
            onClick={() => {
              setTestDone(false);
              save({});
            }}
          >
            Try another test sale
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <Button
        size="lg"
        variant="outline"
        className="h-14 text-base"
        onClick={() => setScanning(true)}
      >
        Scan an item label
      </Button>
      {toast && (
        <p role="status" className="rounded-md border bg-card px-3 py-2 text-base font-medium">
          {toast}
        </p>
      )}
      {!skipSections && !activeSection && (
        <SectionGrid slug={slug} sections={sections} basePath={testSale ? path : undefined} />
      )}
      {(skipSections || activeSection) && (
        <>
          {activeSection && (
            <div className="flex flex-col gap-2">
              <a
                href={path}
                className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
              >
                Back to the stand
              </a>
              <h2
                ref={sectionHeading}
                tabIndex={-1}
                className="text-2xl font-semibold outline-none"
                data-testid="section-heading"
              >
                {activeSection.label}
              </h2>
            </div>
          )}
          {showRegulated && (
            <p className="rounded-lg border bg-card px-3 py-2 text-base">{COMPLIANCE_ACK_TEXT}</p>
          )}
          <ul
            className="flex flex-col gap-3"
            aria-label="For sale"
            data-testid="for-sale"
          >
            {visibleItems.map((it) => {
              const q = cart[it.id] ?? 0;
              return (
                <li
                  key={it.id}
                  data-id={it.id}
                  className="flex items-center gap-3 rounded-lg border bg-card p-3"
                >
                  {it.photoVersion ? (
                    // eslint-disable-next-line @next/next/no-img-element -- item photo served from this site
                    <img
                      src={`/api/item-photo/${it.id}?v=${encodeURIComponent(it.photoVersion)}`}
                      alt=""
                      width={56}
                      height={56}
                      loading="lazy"
                      decoding="async"
                      className="size-14 shrink-0 rounded-md object-cover"
                    />
                  ) : null}
                  <button
                    type="button"
                    className="min-h-11 min-w-0 flex-1 rounded-md text-left"
                    onClick={() => change(it.id, 1)}
                  >
                    <p className="text-lg font-semibold">{it.name}</p>
                    <p className="text-lg">{money(it.priceCents)}</p>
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
          {sectionPreorders.length > 0 && (
            <div>
              <h3 className="mb-2 text-lg font-semibold">Reserve ahead</h3>
              <PreorderShop
                slug={slug}
                items={sectionPreorders}
                cancelNote={preorderCancelNote}
                timeZone={timeZone}
              />
            </div>
          )}
        </>
      )}
      {footer}
    </div>

      <div
          ref={barRef}
          data-testid="pay-bar"
          className="z-40 shrink-0 border-t bg-card p-4 shadow-lg"
          style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            {offerCard && saveCardEnabled && (
              <label className="flex min-h-11 items-center gap-3 text-base">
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
                disabled={count === 0 || busy}
                onClick={
                  demo
                    ? () => {
                        setDemoPreview(true);
                        setDemoPick(null);
                      }
                    : testSale
                      ? () => setTestPreview(true)
                      : offerCard
                        ? payCard
                        : openSheet
                }
              >
                {busy ? "One moment…" : `Pay ${totalLabel}`}
              </Button>
            </div>
            {offerCard && (
              <Button
                variant="outline"
                className="h-14 w-full text-base"
                disabled={count === 0 || busy}
                onClick={openSheet}
              >
                I&apos;ll pay another way
              </Button>
            )}
          </div>
          {error && (
            <div className="mx-auto mt-2 flex max-w-3xl flex-col gap-2">
              <p role="alert" className="font-medium text-[#8a1c14]">
                {error}
              </p>
              {canRetry && (
                <Button
                  variant="outline"
                  className="h-11 self-start"
                  onClick={() => retryRef.current?.()}
                >
                  Try again
                </Button>
              )}
            </div>
          )}
        </div>

      {testSale && testPreview && (
        <TestSalePaySheet
          totalLabel={totalLabel}
          cardReady={cardReady && total >= 50}
          payments={payments}
          methods={methods}
          onClose={() => setTestPreview(false)}
          onDone={() => {
            setTestPreview(false);
            save({});
            setTestDone(true);
          }}
        />
      )}

      {demoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          role="presentation"
          onClick={() => setDemoPreview(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-pay-title"
            data-testid="demo-pay-preview"
            className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl"
            style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="demo-pay-title" className="text-xl font-semibold">
                Demo, no charge
              </h2>
              <Button variant="ghost" className="min-h-11" onClick={() => setDemoPreview(false)}>
                Close
              </Button>
            </div>
            <p className="text-base font-medium">
              This walkthrough shows how buyers pay. Nothing is saved and no payment is taken.
            </p>
            <div className="grid gap-3">
              {["Card", "Apple Pay / Google Pay", "Link", "Cash", "Venmo"].map((label) => (
                <Button
                  key={label}
                  variant="outline"
                  className="h-14 text-lg"
                  onClick={() => setDemoPick(label)}
                >
                  {label}
                </Button>
              ))}
            </div>
            {demoPick && (
              <p role="status" className="text-base font-medium">
                Demo, no charge. {demoPick} is not available on this sample stand.
              </p>
            )}
          </div>
        </div>
      )}

      {sheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          role="presentation"
          onClick={() => !busy && setSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pay-sheet-title"
            className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl"
            style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="pay-sheet-title" className="text-xl font-semibold">
                {chosen ? "Finish paying" : "How do you want to pay?"}
              </h2>
              <Button
                variant="ghost"
                className="min-h-11"
                disabled={busy}
                onClick={() => setSheet(false)}
              >
                Close
              </Button>
            </div>
            {demo && (
              <p className="text-base font-medium">Demo, no charge. This walkthrough does not take payment.</p>
            )}
            {!chosen && (
              <div className="grid gap-3">
                {methods.map((o) => {
                  const href =
                    invoice &&
                    paymentLink(
                      o.method,
                      payments,
                      total,
                      paymentNote(
                        invoice.number,
                        lines.map(([id, qty]) => ({ name: byId.get(id)!.name, qty })),
                      ),
                    );
                  if (href) {
                    return (
                      <a
                        key={o.method}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-14 items-center justify-center rounded-lg border-2 border-primary px-4 text-lg font-semibold text-primary"
                        onClick={() => void choose(o)}
                      >
                        Pay {totalLabel} with {o.label}
                      </a>
                    );
                  }
                  return (
                    <Button
                      key={o.method}
                      variant="outline"
                      className="h-14 text-lg"
                      disabled={busy}
                      onClick={() => void choose(o)}
                    >
                      {busy ? "One moment…" : `Pay ${totalLabel} with ${o.label}`}
                    </Button>
                  );
                })}
                {methods.length === 0 && (
                  <p>This stand hasn&apos;t set up payment options yet. Please leave cash if you can.</p>
                )}
              </div>
            )}
            {chosen && invoice && (
              <div className="flex flex-col gap-3" role="region" aria-label="Finish paying">
                {chosen.method === "cash" ? (
                  <p className="text-lg">
                    Put <strong>{totalLabel}</strong> in the box. Exact change helps, since
                    nobody&apos;s here to make change. If there&apos;s a pen, write{" "}
                    <strong>#{invoice.number}</strong> on the bill.
                  </p>
                ) : chosen.method === "square" ? (
                  <p className="text-lg">
                    On the card page, enter <strong>{totalLabel}</strong> and add{" "}
                    <strong>#{invoice.number}</strong> to the note.
                  </p>
                ) : chosen.manualNote ? (
                  <p className="text-lg">
                    The total is filled in. Please add <strong>#{invoice.number}</strong> to the
                    note so the stand can match your payment.
                  </p>
                ) : (
                  <p className="text-lg">
                    {METHOD_LABEL[chosen.method]} should open with the total and invoice number
                    filled in. Just send it.
                  </p>
                )}
                {chosen.method !== "cash" &&
                  paymentLink(
                    chosen.method,
                    payments,
                    total,
                    paymentNote(
                      invoice.number,
                      lines.map(([id, qty]) => ({ name: byId.get(id)!.name, qty })),
                    ),
                  ) && (
                    <a
                      className="flex min-h-14 items-center justify-center rounded-lg border-2 border-primary px-4 text-lg font-semibold text-primary"
                      href={
                        paymentLink(
                          chosen.method,
                          payments,
                          total,
                          paymentNote(
                            invoice.number,
                            lines.map(([id, qty]) => ({ name: byId.get(id)!.name, qty })),
                          ),
                        )!
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open {chosen.label} again
                    </a>
                  )}
                <Button
                  size="lg"
                  className="h-14 text-lg"
                  disabled={busy}
                  onClick={() => void confirmPaid()}
                >
                  {busy ? "One moment…" : DONE_LABEL[chosen.method]}
                </Button>
                <Button
                  variant="link"
                  className="self-start px-0"
                  disabled={busy}
                  onClick={() => setChosen(null)}
                >
                  Choose a different way to pay
                </Button>
                <Button
                  variant="link"
                  className="self-start px-0"
                  disabled={busy}
                  onClick={async () => {
                    if (!invoice) return;
                    setBusy(true);
                    const r = await call(`/api/i/${invoice.token}`, "POST", { action: "cancel" });
                    setBusy(false);
                    if (!r.ok) return fail(r.error, () => undefined);
                    setInvoice(null);
                    try {
                      sessionStorage.removeItem(invKey);
                    } catch {}
                    setChosen(null);
                    setSheet(false);
                  }}
                >
                  I changed my mind (cancel this order)
                </Button>
              </div>
            )}
            {error && (
              <div className="flex flex-col gap-2">
                <p role="alert" className="font-medium text-[#8a1c14]">
                  {error}
                </p>
                {canRetry && (
                  <Button
                    variant="outline"
                    className="h-11 self-start"
                    onClick={() => retryRef.current?.()}
                  >
                    Try again
                  </Button>
                )}
              </div>
            )}
            <noscript>
              <p>
                Prefer a full page? After you add items, use the invoice link from checkout if this
                sheet doesn&apos;t work.
              </p>
            </noscript>
          </div>
        </div>
      )}
      {scanning && <Scanner onCode={onCode} onClose={() => setScanning(false)} />}
    </div>
  );
}
