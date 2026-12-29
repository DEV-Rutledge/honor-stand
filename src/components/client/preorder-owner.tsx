"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { call } from "./api";
import { Scanner } from "./scanner";
import { card, input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/money";
import { formatWindow } from "@/lib/preorder-time";

const COMPLIANCE_ACK_TEXT =
  "I'm responsible for meeting the processing, inspection, licensing and labeling rules that apply to this item.";

export type OwnerItem = {
  id: string;
  name: string;
  note: string;
  category: string;
  priceType: "fixed" | "deposit";
  priceCents: number;
  finalPriceCents: number | null;
  pricePerLbCents: number | null;
  qtyOffered: number;
  perOrderLimit: number;
  open: boolean;
  windowIds: string[];
};

export type OwnerWindow = {
  id: string;
  startsAt: string;
  endsAt: string;
  place: string;
  capacity: number;
  cancelledAt: string | null;
};

export type OwnerOrder = {
  id: string;
  number: number;
  pickupCode: string;
  windowId: string;
  buyerName: string;
  buyerNote: string;
  status: string;
  paidCents: number;
  deposit: boolean;
  balanceCents: number | null;
  balanceStatus: string;
  cancelRequestedAt: string | null;
  lines: { name: string; qty: number }[];
};

const CATS = ["produce", "eggs", "baked", "meat", "poultry", "dairy", "other"];

export function PreorderOwner({
  timeZone,
  cancelNote,
  items,
  windows,
  orders,
  products,
}: {
  timeZone: string;
  cancelNote: string;
  items: OwnerItem[];
  windows: OwnerWindow[];
  orders: OwnerOrder[];
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [code, setCode] = useState("");
  const [note, setNote] = useState(cancelNote);
  const liveWindows = windows.filter((w) => !w.cancelledAt);

  async function post(url: string, body: unknown, method: "POST" | "PATCH" = "POST") {
    setError(null);
    const r = await call(url, method, body);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function addWindow(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { zonedLocalToUtc } = await import("@/lib/preorder-time");
    const startsAt = zonedLocalToUtc(String(f.get("date")), String(f.get("start")), timeZone);
    const endsAt = zonedLocalToUtc(String(f.get("date")), String(f.get("end")), timeZone);
    await post("/api/manage/preorders/windows", {
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      place: String(f.get("place") || "At the stand"),
      capacity: Number(f.get("capacity")),
    });
  }

  async function addItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const priceType = String(f.get("priceType")) as "fixed" | "deposit";
    const windowIds = liveWindows.filter((w) => f.get(`win-${w.id}`)).map((w) => w.id);
    const price = Number(f.get("price"));
    await post("/api/manage/preorders/items", {
      name: String(f.get("name")),
      note: String(f.get("note") || ""),
      category: String(f.get("category")),
      priceType,
      priceCents: Math.round(price * 100),
      finalPriceCents: f.get("final") ? Math.round(Number(f.get("final")) * 100) : null,
      pricePerLbCents: f.get("perLb") ? Math.round(Number(f.get("perLb")) * 100) : null,
      qtyOffered: Number(f.get("qty")),
      perOrderLimit: Number(f.get("limit") || 10),
      productId: String(f.get("productId") || "") || null,
      windowIds,
      open: true,
      complianceAck: f.get("ack") === "on",
    });
  }

  return (
    <div className="flex flex-col gap-8">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      <section className={card}>
        <h2 className="mb-2 text-xl font-semibold">Cancellation note</h2>
        <p className="mb-2 text-sm text-muted-foreground">
          Buyers see this before they pay. Honor Stand does not enforce refund rules.
        </p>
        <textarea
          className={input}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label="Cancellation note"
        />
        <Button
          className="mt-2"
          type="button"
          onClick={() => post("/api/manage/preorders/orders", { action: "cancel_note", note })}
        >
          Save note
        </Button>
      </section>

      <section>
        <h2 className="mb-2 text-xl font-semibold">Pickup windows</h2>
        <form className={`${card} mb-3 flex flex-col gap-2`} onSubmit={addWindow} aria-label="Add a pickup window">
          <label className={label} htmlFor="win-date">
            Date
          </label>
          <input id="win-date" name="date" type="date" required className={input} />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label} htmlFor="win-start">
                Starts
              </label>
              <input id="win-start" name="start" type="time" required className={input} />
            </div>
            <div>
              <label className={label} htmlFor="win-end">
                Ends
              </label>
              <input id="win-end" name="end" type="time" required className={input} />
            </div>
          </div>
          <label className={label} htmlFor="win-place">
            Place
          </label>
          <input id="win-place" name="place" className={input} defaultValue="At the stand" />
          <label className={label} htmlFor="win-cap">
            How many orders
          </label>
          <input id="win-cap" name="capacity" type="number" min={0} required className={input} defaultValue={10} />
          <Button type="submit">Add window</Button>
        </form>
        <ul className="flex flex-col gap-2">
          {windows.map((w) => {
            const shown = formatWindow(new Date(w.startsAt), new Date(w.endsAt), timeZone);
            return (
              <li key={w.id} className={card}>
                <p className="font-medium">
                  {shown.day} · {shown.range}
                </p>
                <p className="text-sm text-muted-foreground">
                  {w.place} · {w.capacity} orders
                  {w.cancelledAt ? " · cancelled" : ""}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-xl font-semibold">Preorder items</h2>
        {liveWindows.length === 0 ? (
          <p className="text-muted-foreground">Add a pickup window first.</p>
        ) : (
          <form className={`${card} mb-3 flex flex-col gap-2`} onSubmit={addItem} aria-label="Add a preorder item">
            <label className={label} htmlFor="item-name">
              Name
            </label>
            <input id="item-name" name="name" required className={input} />
            <label className={label} htmlFor="item-note">
              Note
            </label>
            <input id="item-note" name="note" className={input} />
            <label className={label} htmlFor="item-cat">
              Category
            </label>
            <select id="item-cat" name="category" className={input} defaultValue="eggs">
              {CATS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className={label} htmlFor="item-type">
              Price type
            </label>
            <select id="item-type" name="priceType" className={input} defaultValue="fixed">
              <option value="fixed">Pay in full</option>
              <option value="deposit">Deposit now, balance later</option>
            </select>
            <label className={label} htmlFor="item-price">
              Price or deposit per unit
            </label>
            <input id="item-price" name="price" required className={input} inputMode="decimal" />
            <label className={label} htmlFor="item-final">
              Full price per unit (deposit items)
            </label>
            <input id="item-final" name="final" className={input} inputMode="decimal" />
            <label className={label} htmlFor="item-lb">
              Price per lb (weight items)
            </label>
            <input id="item-lb" name="perLb" className={input} inputMode="decimal" />
            <label className={label} htmlFor="item-qty">
              How many offered
            </label>
            <input id="item-qty" name="qty" type="number" min={0} required className={input} defaultValue={12} />
            <label className={label} htmlFor="item-limit">
              Limit per order
            </label>
            <input id="item-limit" name="limit" type="number" min={1} className={input} defaultValue={10} />
            <label className={label} htmlFor="item-product">
              Share stock with a stand product (optional)
            </label>
            <select id="item-product" name="productId" className={input} defaultValue="">
              <option value="">Not linked</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <fieldset>
              <legend className={label}>Pickup windows</legend>
              {liveWindows.map((w) => {
                const shown = formatWindow(new Date(w.startsAt), new Date(w.endsAt), timeZone);
                return (
                  <label key={w.id} className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" name={`win-${w.id}`} defaultChecked />
                    {shown.day} {shown.range}
                  </label>
                );
              })}
            </fieldset>
            <label className="flex min-h-11 items-start gap-2 text-sm">
              <input type="checkbox" name="ack" className="mt-1" />
              {COMPLIANCE_ACK_TEXT}
            </label>
            <Button type="submit">Add preorder item</Button>
          </form>
        )}
        <ul className="flex flex-col gap-2" aria-label="Preorder items">
          {items.map((it) => (
            <li key={it.id} className={card}>
              <p className="font-medium">{it.name}</p>
              <p className="text-sm text-muted-foreground">
                {it.priceType === "deposit" ? "Deposit " : ""}
                {formatCents(it.priceCents)} · {it.qtyOffered} offered
                {it.open ? "" : " · closed"}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-xl font-semibold">Pickup</h2>
        <div className={`${card} flex flex-col gap-2`}>
          <label className={label} htmlFor="pickup-code">
            Pickup code
          </label>
          <input
            id="pickup-code"
            className={input}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => post("/api/manage/preorders/orders", { action: "pickup", code })}
            >
              Mark picked up
            </Button>
            <Button type="button" variant="outline" onClick={() => setScan(true)}>
              Scan pickup code
            </Button>
          </div>
        </div>
        {scan && (
          <Scanner
            onCode={(text) => {
              const m = text.match(/[A-Z0-9]{6}/i);
              setCode((m?.[0] ?? text).toUpperCase());
              setScan(false);
            }}
            onClose={() => setScan(false)}
          />
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Orders and pickup list</h2>
          <a
            className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
            href="/api/manage/preorders/export"
          >
            Export CSV
          </a>
        </div>
        <ul className="flex flex-col gap-3" data-testid="preorder-orders">
          {orders.map((o) => {
            const w = windows.find((x) => x.id === o.windowId);
            const shown = w ? formatWindow(new Date(w.startsAt), new Date(w.endsAt), timeZone) : null;
            const line = o.lines[0];
            return (
              <li key={o.id} className={card}>
                <p className="font-medium">
                  #{o.number} · {o.buyerName} · {o.pickupCode}
                </p>
                <p className="text-sm">
                  {line ? `${line.qty} ${line.name}` : ""} · {o.status}
                  {o.deposit ? " · deposit" : ""}
                  {o.balanceStatus === "due" ? ` · Balance due ${formatCents(o.balanceCents ?? 0)}` : ""}
                </p>
                {shown && (
                  <p className="text-sm text-muted-foreground">
                    {shown.day} {shown.range}
                  </p>
                )}
                {o.buyerNote && <p className="text-sm">Note: {o.buyerNote}</p>}
                {o.cancelRequestedAt && <p className="text-sm">Buyer asked to cancel</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {o.status === "reserved" && (
                    <Button
                      type="button"
                      onClick={() =>
                        post("/api/manage/preorders/orders", { action: "pickup", orderId: o.id })
                      }
                    >
                      Picked up
                    </Button>
                  )}
                  {o.status === "reserved" && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        post("/api/manage/preorders/orders", { action: "no_show", orderId: o.id })
                      }
                    >
                      No-show
                    </Button>
                  )}
                  {o.deposit && o.status === "reserved" && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        const weight = window.prompt("Hanging weight in lb");
                        if (!weight) return;
                        await post("/api/manage/preorders/orders", {
                          action: "final_price",
                          orderId: o.id,
                          weightLb: Number(weight),
                        });
                        await post("/api/manage/preorders/orders", {
                          action: "send_balance",
                          orderId: o.id,
                        });
                      }}
                    >
                      Enter final weight
                    </Button>
                  )}
                  {o.balanceStatus === "due" && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        post("/api/manage/preorders/orders", {
                          action: "balance_other",
                          orderId: o.id,
                        })
                      }
                    >
                      Balance paid another way
                    </Button>
                  )}
                  {o.cancelRequestedAt && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          post("/api/manage/preorders/orders", {
                            action: "refund",
                            orderId: o.id,
                            amountCents: o.paidCents,
                            confirm: true,
                          })
                        }
                      >
                        Refund
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          post("/api/manage/preorders/orders", {
                            action: "decline_cancel",
                            orderId: o.id,
                            note: "",
                          })
                        }
                      >
                        Decline
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
