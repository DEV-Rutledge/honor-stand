"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { customSheetSchema, layout, MM, perSheet, qrOnly, SHEETS, type Sheet } from "@/lib/labels";
import { card, input, label as labelCls, smallInput } from "@/components/chrome";
import { Button } from "@/components/ui/button";

type Item = { id: string; name: string; priceCents: number; url: string; svg: string };

const money = (c: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(c / 100);

const CUSTOM_DEFAULT = {
  unit: "in" as "in" | "mm",
  pageW: 8.5,
  pageH: 11,
  labelW: 2,
  labelH: 2,
  cols: 3,
  rows: 4,
  top: 0.5,
  left: 0.5,
  colGap: 0.5,
  rowGap: 0.5,
  round: false,
};

export function LabelDesigner({ items, standName }: { items: Item[]; standName?: string }) {
  const [sheetId, setSheetId] = useState("avery-5160");
  const [custom, setCustom] = useState(CUSTOM_DEFAULT);
  const [copies, setCopies] = useState<Record<string, number>>(() =>
    Object.fromEntries(items.map((i) => [i.id, 1])),
  );
  const [start, setStart] = useState(1);
  const [showPrice, setShowPrice] = useState(false);
  const [showStandName, setShowStandName] = useState(false);
  const [nudge, setNudge] = useState({ x: 0, y: 0 }); // mm

  const parsedCustom = customSheetSchema.safeParse(custom);
  const sheet: Sheet | null =
    sheetId === "custom"
      ? parsedCustom.success
        ? parsedCustom.data
        : null
      : SHEETS.find((s) => s.id === sheetId)!;

  const expanded = useMemo(
    () => items.flatMap((i) => Array.from({ length: copies[i.id] ?? 0 }, () => i)),
    [items, copies],
  );
  const placed = sheet ? layout(sheet, expanded, start, { x: nudge.x * MM, y: nudge.y * MM }) : [];
  const pages = placed.length ? Math.max(...placed.map((p) => p.page)) + 1 : 0;
  const small = sheet ? qrOnly(sheet) : false;

  const num = (v: string) => (v.trim() === "" ? 0 : Number(v));
  const customField = (key: keyof typeof CUSTOM_DEFAULT, name: string, step = "0.01") => (
    <label className="flex flex-col text-sm">
      <span className="font-medium">{name}</span>
      <input
        className={input}
        type="number"
        step={step}
        min={0}
        value={custom[key] as number}
        onChange={(e) => setCustom({ ...custom, [key]: num(e.target.value) })}
      />
    </label>
  );

  if (items.length === 0) return <p>Add products first, then print their labels here.</p>;

  return (
    <div className="flex flex-col gap-5">
      <section className={`${card} flex flex-col gap-4 print:hidden`} aria-label="Label settings">
        <div>
          <label className={labelCls} htmlFor="sheet">
            Label sheet
          </label>
          <select
            id="sheet"
            className={input}
            value={sheetId}
            onChange={(e) => setSheetId(e.target.value)}
          >
            {SHEETS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="custom">Custom size…</option>
          </select>
          {sheet && !sheet.measured && (
            <p className="mt-1 text-sm text-muted-foreground">
              Print a test page on plain paper first and hold it against your sheet. Use the nudge
              below if it&apos;s off.
            </p>
          )}
        </div>

        {sheetId === "custom" && (
          <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <legend className="mb-2 text-sm font-medium">Custom sheet</legend>
            <label className="flex flex-col text-sm">
              <span className="font-medium">Unit</span>
              <select
                className={input}
                value={custom.unit}
                onChange={(e) => setCustom({ ...custom, unit: e.target.value as "in" | "mm" })}
              >
                <option value="in">inches</option>
                <option value="mm">mm</option>
              </select>
            </label>
            {customField("pageW", "Page width")}
            {customField("pageH", "Page height")}
            {customField("labelW", "Label width")}
            {customField("labelH", "Label height")}
            {customField("cols", "Columns", "1")}
            {customField("rows", "Rows", "1")}
            {customField("top", "Top margin")}
            {customField("left", "Left margin")}
            {customField("colGap", "Gap between columns")}
            {customField("rowGap", "Gap between rows")}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={custom.round}
                onChange={(e) => setCustom({ ...custom, round: e.target.checked })}
              />
              Round labels
            </label>
            {!parsedCustom.success && (
              <p role="alert" className="col-span-full font-medium text-[#8a1c14]">
                {parsedCustom.error.issues[0]?.message}
              </p>
            )}
          </fieldset>
        )}

        <fieldset>
          <legend className="mb-2 text-sm font-medium">How many of each</legend>
          <ul className="flex flex-col gap-2">
            {items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3">
                <span>{i.name}</span>
                <input
                  className={`${smallInput} w-20 shrink-0`}
                  type="number"
                  min={0}
                  max={200}
                  aria-label={`Copies of ${i.name}`}
                  value={copies[i.id] ?? 0}
                  onChange={(e) =>
                    setCopies({
                      ...copies,
                      [i.id]: Math.max(0, Math.min(200, Math.floor(num(e.target.value)))),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </fieldset>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="flex flex-col text-sm">
            <span className="font-medium">Start at label #</span>
            <input
              className={input}
              type="number"
              min={1}
              max={sheet ? perSheet(sheet) : 1}
              value={start}
              onChange={(e) => setStart(Math.max(1, Math.floor(num(e.target.value))))}
            />
          </label>
          <label className="flex flex-col text-sm">
            <span className="font-medium">Nudge right (mm)</span>
            <input
              className={input}
              type="number"
              step="0.5"
              value={nudge.x}
              onChange={(e) => setNudge({ ...nudge, x: num(e.target.value) })}
            />
          </label>
          <label className="flex flex-col text-sm">
            <span className="font-medium">Nudge down (mm)</span>
            <input
              className={input}
              type="number"
              step="0.5"
              value={nudge.y}
              onChange={(e) => setNudge({ ...nudge, y: num(e.target.value) })}
            />
          </label>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={showPrice}
              onChange={(e) => setShowPrice(e.target.checked)}
              disabled={small}
            />
            Print prices
          </label>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={showStandName}
              onChange={(e) => setShowStandName(e.target.checked)}
              disabled={small}
            />
            Print stand name
          </label>
        </div>
        {showPrice && !small && (
          <p className="text-sm text-muted-foreground">
            Printed prices go stale when you change them. Buyers always see today&apos;s price when
            they scan.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={() => window.print()} disabled={!sheet || placed.length === 0}>
            Print {placed.length} label{placed.length === 1 ? "" : "s"}
          </Button>
          <span className="text-sm text-muted-foreground">
            {pages} sheet{pages === 1 ? "" : "s"}. Print at 100% scale (&quot;Actual size&quot;),
            not &quot;Fit to page&quot;.
          </span>
        </div>
      </section>

      {sheet && (
        <PrintPages sheet={sheet} pages={pages}>
          {(page) =>
            placed
              .filter((p) => p.page === page)
              .map((p, k) => (
                <LabelCell
                  key={k}
                  sheet={sheet}
                  x={p.x}
                  y={p.y}
                  item={p.item}
                  small={small}
                  showPrice={showPrice && !small}
                  standName={showStandName && !small ? standName : undefined}
                />
              ))
          }
        </PrintPages>
      )}
    </div>
  );
}

function LabelCell({
  sheet,
  x,
  y,
  item,
  small,
  showPrice,
  standName,
}: {
  sheet: Sheet;
  x: number;
  y: number;
  item: Item;
  small: boolean;
  showPrice: boolean;
  standName?: string;
}) {
  const w = sheet.labelW;
  const h = sheet.labelH;
  const wide = w >= h * 1.6; // QR on the left, text on the right
  const qrSize = small
    ? Math.min(w, h) * 0.92
    : wide
      ? h * 0.86
      : Math.min(w, h) * (sheet.round ? 0.58 : 0.66);
  return (
    <div
      data-label
      className={`absolute flex overflow-hidden bg-white text-black ${sheet.round ? "rounded-full" : ""} ${wide ? "flex-row items-center gap-[0.06in] px-[0.08in]" : "flex-col items-center justify-center text-center"}`}
      style={{ left: `${x}in`, top: `${y}in`, width: `${w}in`, height: `${h}in` }}
    >
      <div
        style={{ width: `${qrSize}in`, height: `${qrSize}in` }}
        className="shrink-0 [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: item.svg }}
      />
      {!small && (
        <div
          className={`min-w-0 ${wide ? "" : "px-[0.05in]"}`}
          style={{ fontSize: `${Math.max(7, Math.min(16, h * 11))}pt`, lineHeight: 1.15 }}
        >
          <div className="font-semibold">{item.name}</div>
          {showPrice && <div>{money(item.priceCents)}</div>}
          {standName && <div style={{ fontSize: "0.7em" }}>{standName}</div>}
          <div style={{ fontSize: "0.75em" }}>Scan to add</div>
        </div>
      )}
    </div>
  );
}

const subscribe = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};

/** Real-size pages for printing; scaled down to fit the screen for the preview (print always uses 100%). */
export function PrintPages({
  sheet,
  pages,
  children,
}: {
  sheet: { pageW: number; pageH: number };
  pages: number;
  children: (page: number) => React.ReactNode;
}) {
  const width = useSyncExternalStore(
    subscribe,
    () => window.innerWidth,
    () => 1024,
  );
  const scale = Math.min(1, (Math.min(width, 768) - 40) / (sheet.pageW * 96));
  return (
    <section aria-label="Print preview" className="flex flex-col gap-4 print:block print:gap-0">
      <style>{`@page { size: ${sheet.pageW}in ${sheet.pageH}in; margin: 0; }
        @media print { html, body { background: #fff !important; } .print-page { box-shadow: none !important; margin: 0 !important; zoom: 1 !important; } }`}</style>
      {Array.from({ length: pages }, (_, page) => (
        <div
          key={page}
          data-page
          className="print-page relative mx-auto overflow-hidden bg-white shadow-md print:break-after-page"
          style={{ width: `${sheet.pageW}in`, height: `${sheet.pageH}in`, zoom: scale }}
        >
          {children(page)}
        </div>
      ))}
    </section>
  );
}
