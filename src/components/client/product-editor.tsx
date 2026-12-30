"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { call } from "./api";
import { card, input, label, smallInput } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import { prepareItemPhoto } from "@/lib/photo-client";
import { COMPLIANCE_ACK_TEXT } from "@/lib/preorder-flag";
import { STAND_SECTIONS, type ProductCategoryId } from "@/lib/stand-sections";

export type ProductView = {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  stock: number | null;
  soldOut: boolean;
  active: boolean;
  photoVersion?: string | null;
  category?: ProductCategoryId | null;
  categoryLabel?: string | null;
};

const toPriceText = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

function parsePrice(s: string): number | null {
  const t = s.trim().replace(/^\$/, "");
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return null;
  const [w = "0", f = ""] = t.split(".");
  return Number(w || "0") * 100 + Number(f.padEnd(2, "0") || "0");
}

function ProductForm({
  product,
  onDone,
  nameHint,
}: {
  product?: ProductView;
  onDone?: () => void;
  nameHint?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(product?.name ?? nameHint ?? "");
  const [price, setPrice] = useState(product ? toPriceText(product.priceCents) : "");
  const [note, setNote] = useState(product?.note ?? "");
  const [track, setTrack] = useState(product ? product.stock !== null : false);
  const [stock, setStock] = useState(product?.stock?.toString() ?? "");
  const [soldOut, setSoldOut] = useState(product?.soldOut ?? false);
  const [category, setCategory] = useState<ProductCategoryId | "">(
    product?.category ?? "other",
  );
  const [categoryLabel, setCategoryLabel] = useState(product?.categoryLabel ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idp = product?.id ?? "new";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const priceCents = parsePrice(price);
    if (priceCents === null) return setError("Enter a price like 6 or 6.50");
    let stockNum: number | null = null;
    if (track) {
      if (!/^-?\d{1,6}$/.test(stock.trim())) return setError("Stock is a whole number");
      stockNum = Number(stock);
    }
    const body = {
      name,
      priceCents,
      note,
      stock: stockNum,
      soldOut,
      category: category || null,
      categoryLabel: category === "custom" ? categoryLabel : null,
    };
    setBusy(true);
    const r = product
      ? await call(`/api/manage/products/${product.id}`, "PATCH", {
          action: "update",
          product: body,
        })
      : await call("/api/manage/products", "POST", body);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setError(null);
    if (!product) {
      setName("");
      setPrice("");
      setNote("");
      setStock("");
      setTrack(false);
      setCategory("other");
      setCategoryLabel("");
    }
    onDone?.();
    router.refresh();
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3"
      noValidate
      aria-label={product ? `Edit ${product.name}` : "Add a product"}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <div>
          <label className={label} htmlFor={`name-${idp}`}>
            Name
          </label>
          <input
            id={`name-${idp}`}
            className={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="Eggs (dozen)"
          />
        </div>
        <div>
          <label className={label} htmlFor={`price-${idp}`}>
            Price
          </label>
          <input
            id={`price-${idp}`}
            className={input}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            placeholder="6.00"
          />
        </div>
      </div>
      <div>
        <label className={label} htmlFor={`note-${idp}`}>
          Note for buyers (optional)
        </label>
        <input
          id={`note-${idp}`}
          className={input}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={80}
          placeholder="Brown eggs, collected this morning"
        />
      </div>
      <div>
        <label className={label} htmlFor={`cat-${idp}`}>
          Section
        </label>
        <select
          id={`cat-${idp}`}
          className={input}
          value={category}
          onChange={(e) => setCategory(e.target.value as ProductCategoryId | "")}
        >
          {STAND_SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
          <option value="custom">Custom section</option>
        </select>
      </div>
      {category === "custom" && (
        <div>
          <label className={label} htmlFor={`cat-label-${idp}`}>
            Custom section name
          </label>
          <input
            id={`cat-label-${idp}`}
            className={input}
            value={categoryLabel}
            onChange={(e) => setCategoryLabel(e.target.value)}
            maxLength={40}
            placeholder="Honey"
          />
        </div>
      )}
      {(category === "meats" || category === "dairy") && (
        <p className="text-sm text-muted-foreground">{COMPLIANCE_ACK_TEXT}</p>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={track}
            onChange={(e) => setTrack(e.target.checked)}
          />
          Track stock
        </label>
        {track && (
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium">In stock</span>
            <input
              className={`${smallInput} w-24`}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              inputMode="numeric"
              aria-label="In stock"
            />
          </label>
        )}
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={soldOut}
            onChange={(e) => setSoldOut(e.target.checked)}
          />
          Sold out
        </label>
      </div>
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {product ? "Save" : "Add product"}
        </Button>
        {product && (
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function ProductList({
  products,
  nameHint,
}: {
  products: ProductView[];
  nameHint?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const active = products.filter((p) => p.active);
  const hidden = products.filter((p) => !p.active);

  const act = async (id: string, action: "hide" | "show" | "up" | "down") => {
    const r = await call(`/api/manage/products/${id}`, "PATCH", { action });
    if (r.ok) router.refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      {active.length === 0 && (
        <p className="text-muted-foreground">Nothing listed yet. Add the first thing you sell.</p>
      )}
      <ul className="flex flex-col gap-3" aria-label="Products">
        {active.map((p, i) => (
          <li key={p.id} className={card}>
            {editing === p.id ? (
              <ProductForm product={p} onDone={() => setEditing(null)} />
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {p.photoVersion ? (
                  // eslint-disable-next-line @next/next/no-img-element -- item photo served from this site
                  <img
                    src={`/api/item-photo/${p.id}?v=${encodeURIComponent(p.photoVersion)}`}
                    alt=""
                    className="size-14 rounded-md object-cover"
                  />
                ) : (
                  <span
                    className="flex size-14 items-center justify-center rounded-md bg-muted text-lg font-semibold"
                    aria-hidden
                  >
                    {p.name.trim().charAt(0).toUpperCase() || "?"}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-sm text-muted-foreground">
                    ${toPriceText(p.priceCents)}
                    {p.stock !== null && ` · ${p.stock} in stock`}
                    {(p.soldOut || (p.stock !== null && p.stock <= 0)) && " · Sold out"}
                    {` · ${
                      p.category === "custom" && p.categoryLabel
                        ? p.categoryLabel
                        : STAND_SECTIONS.find((s) => s.id === p.category)?.label ?? "Other"
                    }`}
                  </p>
                  <ItemPhotoControls product={p} />
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    aria-label={`Move ${p.name} up`}
                    disabled={i === 0}
                    onClick={() => act(p.id, "up")}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Move ${p.name} down`}
                    disabled={i === active.length - 1}
                    onClick={() => act(p.id, "down")}
                  >
                    ↓
                  </Button>
                  <Button
                    variant="outline"
                    aria-label={`Edit ${p.name}`}
                    onClick={() => setEditing(p.id)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Hide ${p.name}`}
                    onClick={() => act(p.id, "hide")}
                  >
                    Hide
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <section className={card} aria-labelledby="add">
        <h2 id="add" className="mb-3 text-lg font-semibold">
          Add a product
        </h2>
        <ProductForm key={nameHint ?? "new"} nameHint={nameHint} />
      </section>
      {hidden.length > 0 && (
        <div>
          <Button
            variant="link"
            onClick={() => setShowHidden((v) => !v)}
            aria-expanded={showHidden}
          >
            {showHidden ? "Hide" : "Show"} hidden products ({hidden.length})
          </Button>
          {showHidden && (
            <ul className="mt-2 flex flex-col gap-2" aria-label="Hidden products">
              {hidden.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-md bg-muted p-3"
                >
                  <span>{p.name}</span>
                  <Button variant="outline" onClick={() => act(p.id, "show")}>
                    Show again
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ItemPhotoControls({ product }: { product: ProductView }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await prepareItemPhoto(file);
      const r = await call(`/api/manage/products/${product.id}/photo`, "PUT", blob);
      if (!r.ok) setError(r.error);
      else router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that photo");
    }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    const r = await call(`/api/manage/products/${product.id}/photo`, "DELETE");
    setBusy(false);
    if (!r.ok) setError(r.error);
    else router.refresh();
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <label className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4">
        {product.photoVersion ? "Replace photo" : "Add photo"}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={busy}
          aria-label={
            product.photoVersion
              ? `Replace photo of ${product.name}`
              : `Add photo of ${product.name}`
          }
          onChange={(e) => void upload(e.target.files?.[0])}
        />
      </label>
      {product.photoVersion && (
        <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
          Remove photo
        </Button>
      )}
      {error && (
        <p role="alert" className="w-full text-sm font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
    </div>
  );
}
