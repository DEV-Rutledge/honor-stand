"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { call } from "./api";
import { card, smallInput } from "@/components/chrome";
import { Button } from "@/components/ui/button";

export function StockCountForm({
  day,
  products,
}: {
  day: string;
  products: { id: string; name: string; stock: number }[];
}) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  if (!products.length) return null;

  async function save(e: FormEvent) {
    e.preventDefault();
    const counts = products
      .map((p) => ({ productId: p.id, counted: Number(vals[p.id]) }))
      .filter((c) => Number.isInteger(c.counted) && c.counted >= 0);
    if (!counts.length) return setMsg("Enter what's left for at least one item.");
    const r = await call("/api/manage/stock-counts", "POST", { day, counts });
    if (r.ok) {
      setMsg("Count saved.");
      router.refresh();
    } else setMsg(r.error);
  }

  return (
    <form onSubmit={save} className={`${card} flex flex-col gap-3`} aria-label="End of day count">
      <h3 className="font-semibold">End-of-day count</h3>
      <p className="text-sm text-muted-foreground">
        Type what&apos;s still on the stand. A gap means items left without a checkout.
      </p>
      {products.map((p) => (
        <label key={p.id} className="flex items-center justify-between gap-3">
          <span>
            {p.name} <span className="text-sm text-muted-foreground">(records say {p.stock})</span>
          </span>
          <input
            className={`${smallInput} w-20`}
            inputMode="numeric"
            aria-label={`Count left for ${p.name}`}
            value={vals[p.id] ?? ""}
            onChange={(e) => setVals({ ...vals, [p.id]: e.target.value })}
          />
        </label>
      ))}
      {msg && <p role="status">{msg}</p>}
      <Button type="submit" className="self-start">
        Save count
      </Button>
    </form>
  );
}
