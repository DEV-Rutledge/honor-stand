"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { call } from "./api";
import { PrintPages } from "./label-designer";
import { card, input, label as labelCls } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import { BRAND_DEFAULTS, POWERED_BY } from "@/lib/brand-defaults";
import {
  fitFullSignQr,
  fitHalfSheetQr,
  halfSheetLayout,
  KIT_CTA,
  KIT_MASCOT_SRC,
  KIT_PAPER,
  KIT_PIECES,
  KIT_QR_MIN,
  KIT_QR_TARGET,
  KIT_STEPS,
  KIT_STICKER_CTA,
  KIT_STICKER_SHEETS,
  kitPayStep,
  paymentLines,
  plainUrl,
  PRICE_STALE_NOTE,
  priceCardLayout,
  qrSizeWarning,
  roundQuietZoneFits,
  stickerLayout,
  stickerPages,
  stickerQrMin,
  stickerQrTarget,
  type KitPaperId,
  type KitPieceId,
  type KitStickerSheetId,
} from "@/lib/kit";
import { MM, perSheet, type Sheet } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Payments } from "@/lib/payments";
import { contrast, MIN_SIGN_CONTRAST, type Sign } from "@/lib/sign";
import { groupStandSections, shouldSkipSections } from "@/lib/stand-sections";

export type KitProduct = {
  id: string;
  name: string;
  priceCents: number;
  note: string;
  soldOut: boolean;
  url: string;
  svg: string;
  category?: string | null;
  categoryLabel?: string | null;
};

export type KitSectionQr = {
  key: string;
  url: string;
  svg: string;
};

const phoneMq = "(max-width: 767px)";
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(phoneMq);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function KitDesigner({
  slug,
  standName,
  buyerUrl,
  todayUrl,
  buyerQr,
  todayQr,
  initial,
  hasLogo,
  hasPhoto,
  photoVersion,
  payments,
  brandBg,
  brandFg,
  brandingSaved,
  products,
  sectionQrs = [],
  cardReady,
  readOnly = false,
}: {
  slug: string;
  standName: string;
  buyerUrl: string;
  todayUrl: string;
  buyerQr: string;
  todayQr: string;
  initial: Sign;
  hasLogo: boolean;
  hasPhoto: boolean;
  photoVersion: string | null;
  payments: Payments;
  brandBg: string;
  brandFg: string;
  brandingSaved: boolean;
  products: KitProduct[];
  sectionQrs?: KitSectionQr[];
  cardReady: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(phoneMq).matches,
    () => false,
  );
  const [s, setS] = useState<Sign>(initial);
  const [piece, setPiece] = useState<KitPieceId>("full");
  const [sheetId, setSheetId] = useState<KitStickerSheetId>("avery-94102");
  const [copies, setCopies] = useState(12);
  const [start, setStart] = useState(1);
  const [nudge, setNudge] = useState({ x: 0, y: 0 });
  const [cardKind, setCardKind] = useState<"quarter" | "half">("quarter");
  const [cardMode, setCardMode] = useState<"item" | "category">("item");
  const [includeSoldOut, setIncludeSoldOut] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const inherit = brandingSaved && !s.useOwnColors;
  const bg = inherit ? brandBg : s.bg;
  const fg = inherit ? brandFg : s.fg;
  const ratio = contrast(bg, fg);
  const readable = ratio >= MIN_SIGN_CONTRAST;
  const paper = KIT_PAPER[s.kitPaper];
  const targetUrl = s.kitTarget === "today" ? todayUrl : buyerUrl;
  const qrSvg = s.kitTarget === "today" ? todayQr : buyerQr;
  const payLines = paymentLines(payments);
  const printedTagline = s.taglineOverride.trim() || s.tagline;
  const showPhoto = hasPhoto && s.showPhoto;
  const sheet = KIT_STICKER_SHEETS.find((x) => x.id === sheetId)!;
  const cards = products.filter((p) => includeSoldOut || !p.soldOut);
  const usesSections = !shouldSkipSections(products);
  const sectionCards = usesSections
    ? groupStandSections(cards).map((section) => {
        const qr = sectionQrs.find((s) => s.key === section.key);
        return { ...section, url: qr?.url ?? "", svg: qr?.svg ?? "" };
      })
    : [];
  const printingCategories = piece === "cards" && cardMode === "category" && usesSections;
  const cardCount = printingCategories ? sectionCards.length : cards.length;
  const payStep = kitPayStep({
    cardReady,
    cash: payments.cash,
    venmo: Boolean(payments.venmo),
  });

  const fullFit = fitFullSignQr({
    paper: s.kitPaper,
    photo: showPhoto,
    mascot: s.kitMascot,
    footer: Boolean(s.footer),
  });
  const halfFit = fitHalfSheetQr(s.kitPaper);
  const stickerQr = Math.min(
    stickerQrTarget(sheet),
    sheet.round ? sheet.labelW - 0.2 : sheet.labelH - (sheet.id === "avery-5164" ? 0.7 : 0.55),
  );
  const stickerMin = stickerQrMin(sheet);
  const stickerWarn =
    qrSizeWarning("sticker", stickerQr, stickerMin) ||
    (sheet.round && !roundQuietZoneFits(stickerQr, sheet.labelW)
      ? "The QR quiet zone does not fit inside this round sticker. Pick a square sheet so the code can scan."
      : null);
  const cardQr =
    cardKind === "half" ? KIT_QR_TARGET.cardsHalf : KIT_QR_TARGET.cardsQuarter;
  const cardMin = cardKind === "half" ? KIT_QR_MIN.cardsHalf : KIT_QR_MIN.cardsQuarter;
  const cardWarn = qrSizeWarning("price card", cardQr, cardMin);

  const warning =
    piece === "full"
      ? fullFit.warning
      : piece === "half"
        ? halfFit.warning
        : piece === "stickers"
          ? stickerWarn
          : cardCount === 0
            ? "Add products first, then print price cards. Sold-out items stay off unless you include them."
            : cardWarn;

  const placedStickers = stickerLayout(sheet, copies, start, {
    x: nudge.x * MM,
    y: nudge.y * MM,
  });
  const cardLayout = priceCardLayout(s.kitPaper, cardKind);
  const cardPages = cardCount ? Math.ceil(cardCount / cardLayout.perPage) : 0;

  const previewSheet = useMemo(() => {
    if (piece === "stickers") return { pageW: sheet.pageW, pageH: sheet.pageH };
    return { pageW: paper.w, pageH: paper.h };
  }, [piece, sheet, paper]);

  const pages =
    piece === "stickers"
      ? stickerPages(sheet, copies, start)
      : piece === "cards"
        ? cardPages
        : 1;

  async function save() {
    const r = await call<Sign>("/api/manage/sign", "PUT", s);
    setMsg(r.ok ? { ok: true, text: "Kit saved." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }

  async function markPrinted() {
    if (readOnly) return;
    await call("/api/manage/setup", "POST", { action: "printed" });
  }

  async function printKit() {
    window.print();
    await markPrinted();
  }

  const printLabel = "Print";
  const pdfLabel = phone ? "Save as PDF or print" : "Download PDF";

  return (
    <div className="flex flex-col gap-5">
      <section className={`${card} flex flex-col gap-4 print:hidden`} aria-label="Kit settings">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Kit options</legend>
          <div className="flex flex-col gap-3">
            <div>
              <label className={labelCls} htmlFor="kit-target">
                QR code opens
              </label>
              <select
                id="kit-target"
                className={input}
                value={s.kitTarget}
                onChange={(e) => setS({ ...s, kitTarget: e.target.value as Sign["kitTarget"] })}
              >
                <option value="buyer">Buyer page (shop and pay)</option>
                <option value="today">What&apos;s here today (live list)</option>
              </select>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={s.kitSteps}
                onChange={(e) => setS({ ...s, kitSteps: e.target.checked })}
              />
              Show the three steps
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={s.showPayments}
                onChange={(e) => setS({ ...s, showPayments: e.target.checked })}
              />
              Show how to pay directly (Venmo @name, Cash App $tag…)
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={s.kitMascot}
                onChange={(e) => setS({ ...s, kitMascot: e.target.checked })}
              />
              Show the small mascot on signs
            </label>
            {(piece === "full" || piece === "half" || piece === "cards") && (
              <div>
                <label className={labelCls} htmlFor="kit-paper">
                  Paper
                </label>
                <select
                  id="kit-paper"
                  className={input}
                  value={s.kitPaper}
                  onChange={(e) => setS({ ...s, kitPaper: e.target.value as KitPaperId })}
                >
                  <option value="letter">{KIT_PAPER.letter.name}</option>
                  <option value="a4">{KIT_PAPER.a4.name}</option>
                </select>
              </div>
            )}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Piece</legend>
          <div className="flex flex-col gap-2">
            {KIT_PIECES.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="kit-piece"
                  className="size-5 accent-primary"
                  checked={piece === p.id}
                  onChange={() => setPiece(p.id)}
                />
                {p.name}
              </label>
            ))}
          </div>
        </fieldset>

        {piece === "stickers" && (
          <div className="flex flex-col gap-3">
            <div>
              <label className={labelCls} htmlFor="kit-sheet">
                Sticker sheet
              </label>
              <select
                id="kit-sheet"
                className={input}
                value={sheetId}
                onChange={(e) => setSheetId(e.target.value as KitStickerSheetId)}
              >
                {KIT_STICKER_SHEETS.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
              {!sheet.measured && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Print a test page on plain paper first and hold it against your sheet. Use the
                  nudge below if it&apos;s off.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="flex flex-col text-sm">
                <span className="font-medium">Copies</span>
                <input
                  className={input}
                  type="number"
                  min={1}
                  max={200}
                  value={copies}
                  onChange={(e) =>
                    setCopies(Math.max(1, Math.min(200, Math.floor(Number(e.target.value) || 1))))
                  }
                />
              </label>
              <label className="flex flex-col text-sm">
                <span className="font-medium">Start at label #</span>
                <input
                  className={input}
                  type="number"
                  min={1}
                  max={perSheet(sheet)}
                  value={start}
                  onChange={(e) => setStart(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                />
              </label>
              <label className="flex flex-col text-sm">
                <span className="font-medium">Nudge right (mm)</span>
                <input
                  className={input}
                  type="number"
                  step="0.5"
                  value={nudge.x}
                  onChange={(e) => setNudge({ ...nudge, x: Number(e.target.value) || 0 })}
                />
              </label>
              <label className="flex flex-col text-sm">
                <span className="font-medium">Nudge down (mm)</span>
                <input
                  className={input}
                  type="number"
                  step="0.5"
                  value={nudge.y}
                  onChange={(e) => setNudge({ ...nudge, y: Number(e.target.value) || 0 })}
                />
              </label>
            </div>
          </div>
        )}

        {piece === "cards" && (
          <div className="flex flex-col gap-3">
            {usesSections && (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Price card contents</legend>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="kit-card-mode"
                    className="size-5 accent-primary"
                    checked={cardMode === "item"}
                    onChange={() => setCardMode("item")}
                  />
                  One item per card
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="kit-card-mode"
                    className="size-5 accent-primary"
                    checked={cardMode === "category"}
                    onChange={() => {
                      setCardMode("category");
                      setCardKind("half");
                    }}
                  />
                  One category per card
                </label>
              </fieldset>
            )}
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Price card size</legend>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="kit-card-kind"
                  className="size-5 accent-primary"
                  checked={cardKind === "quarter"}
                  onChange={() => setCardKind("quarter")}
                />
                Quarter sheet · 4 cards per page
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="kit-card-kind"
                  className="size-5 accent-primary"
                  checked={cardKind === "half"}
                  onChange={() => setCardKind("half")}
                />
                Half sheet · 2 cards per page
              </label>
            </fieldset>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={includeSoldOut}
                onChange={(e) => setIncludeSoldOut(e.target.checked)}
              />
              Include sold-out items
            </label>
            <p className="text-sm text-muted-foreground">{PRICE_STALE_NOTE}</p>
          </div>
        )}

        <details className="rounded-md border p-3">
          <summary className="min-h-11 cursor-pointer text-sm font-medium">
            Printing for outdoors
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>
              Print on weatherproof or laser-safe paper, or laminate the sign. Matte lamination
              scans better than gloss, because gloss reflects sun into the camera.
            </li>
            <li>
              Use a sheet protector or acrylic holder if you don&apos;t laminate, and keep the
              plastic flat over the QR code.
            </li>
            <li>Tape or mount the sign flat. A curled or wrinkled QR scans poorly.</li>
            <li>Keep the QR in shade if you can, and out of direct glare.</li>
            <li>
              Use high contrast: dark text on a light background, or the reverse with a dark
              preset. Custom colors still need {MIN_SIGN_CONTRAST}:1.
            </li>
            <li>Print a test page on plain paper first, scan it with your phone, then print the real one.</li>
            <li>Reprint when the sign fades, tears or gets wet.</li>
          </ul>
        </details>

        {!readable && (
          <p role="alert" className="text-sm font-medium text-[#8a1c14]">
            Those colors are too close to read from a distance ({ratio.toFixed(1)}:1, needs{" "}
            {MIN_SIGN_CONTRAST}:1). Pick colors with more contrast on Branding or the Stand sign
            tab.
          </p>
        )}
        {warning && (
          <p role="alert" className="text-sm font-medium text-[#8a1c14]">
            {warning}
          </p>
        )}
        {msg && (
          <p
            role={msg.ok ? "status" : "alert"}
            className={`font-medium ${msg.ok ? "" : "text-[#8a1c14]"}`}
          >
            {msg.text}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!readOnly && (
            <Button onClick={save} disabled={!readable || !s.title.trim()}>
              Save kit
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => void printKit()}
            disabled={!readable || Boolean(warning) || pages === 0}
          >
            {printLabel}
          </Button>
          <Button
            variant="outline"
            onClick={() => void printKit()}
            disabled={!readable || Boolean(warning) || pages === 0}
          >
            {pdfLabel}
          </Button>
          <span className="text-sm text-muted-foreground">
            Print at 100% scale (&quot;Actual size&quot;), not &quot;Fit to page&quot;.
          </span>
        </div>
      </section>

      {pages > 0 && (
        <PrintPages sheet={previewSheet} pages={pages}>
          {(page) => {
            if (piece === "full") {
              return (
                <KitSignFace
                  s={s}
                  bg={bg}
                  fg={fg}
                  tagline={printedTagline}
                  qrSvg={qrSvg}
                  slug={slug}
                  standName={standName}
                  hasLogo={hasLogo}
                  photoSrc={
                    fullFit.photo ? `/api/sign-photo/${slug}?v=${photoVersion ?? "1"}` : null
                  }
                  payLines={payLines}
                  url={targetUrl}
                  qrIn={fullFit.qr}
                  showMascot={fullFit.mascot}
                  showFooter={fullFit.footer}
                  payStep={payStep}
                />
              );
            }
            if (piece === "half") {
              const layout = halfSheetLayout(s.kitPaper);
              return (
                <>
                  {layout.halves.map((half, i) => (
                    <div
                      key={i}
                      className="absolute overflow-hidden"
                      style={{
                        left: `${half.x}in`,
                        top: `${half.y}in`,
                        width: `${half.w}in`,
                        height: `${half.h}in`,
                      }}
                    >
                      <KitHalfFace
                        s={s}
                        bg={bg}
                        fg={fg}
                        tagline={printedTagline}
                        qrSvg={qrSvg}
                        slug={slug}
                        standName={standName}
                        hasLogo={hasLogo}
                        payLines={payLines}
                        url={targetUrl}
                        qrIn={halfFit.qr}
                        showMascot={s.kitMascot}
                        payStep={payStep}
                      />
                    </div>
                  ))}
                  <div
                    data-cut-line
                    aria-hidden
                    className="absolute"
                    style={{
                      left: 0,
                      top: `${layout.cut.y}in`,
                      width: `${layout.cut.w}in`,
                      borderTop: "0.5pt dashed #c0c0c0",
                    }}
                  />
                </>
              );
            }
            if (piece === "stickers") {
              return placedStickers
                .filter((p) => p.page === page)
                .map((p, k) => (
                  <KitSticker
                    key={k}
                    sheet={sheet}
                    x={p.x}
                    y={p.y}
                    qrSvg={qrSvg}
                    standName={standName}
                    url={targetUrl}
                    qrIn={stickerQr}
                  />
                ));
            }
            const slice = printingCategories
              ? sectionCards.slice(page * cardLayout.perPage, (page + 1) * cardLayout.perPage)
              : cards.slice(page * cardLayout.perPage, (page + 1) * cardLayout.perPage);
            return (
              <>
                {printingCategories
                  ? (slice as typeof sectionCards).map((section, i) => {
                      const box = cardLayout.cards[i]!;
                      return (
                        <KitCategoryCard
                          key={section.key}
                          section={section}
                          x={box.x}
                          y={box.y}
                          w={box.w}
                          h={box.h}
                          qrIn={cardQr}
                          standName={standName}
                          bg={bg}
                          fg={fg}
                        />
                      );
                    })
                  : (slice as KitProduct[]).map((item, i) => {
                      const box = cardLayout.cards[i]!;
                      return (
                        <KitPriceCard
                          key={item.id}
                          item={item}
                          x={box.x}
                          y={box.y}
                          w={box.w}
                          h={box.h}
                          qrIn={cardQr}
                          standName={standName}
                          bg={bg}
                          fg={fg}
                        />
                      );
                    })}
                {cardLayout.cuts.map((cut, i) => (
                  <div
                    key={i}
                    data-cut-line
                    aria-hidden
                    className="absolute"
                    style={
                      cut.vertical
                        ? {
                            left: `${cut.x}in`,
                            top: 0,
                            height: `${cardLayout.pageH}in`,
                            borderLeft: "0.5pt dashed #c0c0c0",
                          }
                        : {
                            left: 0,
                            top: `${cut.y}in`,
                            width: `${cardLayout.pageW}in`,
                            borderTop: "0.5pt dashed #c0c0c0",
                          }
                    }
                  />
                ))}
              </>
            );
          }}
        </PrintPages>
      )}
    </div>
  );
}

function QrBlock({
  svg,
  sizeIn,
  standName,
  url,
}: {
  svg: string;
  sizeIn: number;
  standName: string;
  url: string;
}) {
  return (
    <div className="flex flex-col items-center" style={{ gap: "0.06in" }}>
      <div className="bg-white" style={{ padding: "0.08in", border: "2px solid #000" }}>
        <div
          data-kit-qr
          data-qr-in={sizeIn}
          style={{ width: `${sizeIn}in`, height: `${sizeIn}in` }}
          className="[&_svg]:size-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
      <span className="sr-only">QR code that opens {standName}</span>
      <div data-kit-url style={{ fontSize: "9pt" }}>
        {plainUrl(url)}
      </div>
    </div>
  );
}

function StepsList({ payStep, compact }: { payStep: string; compact?: boolean }) {
  return (
    <ol
      data-kit-steps
      className="list-decimal text-left"
      style={{ fontSize: compact ? "10pt" : "13pt", paddingLeft: "1.2em", margin: 0 }}
    >
      {KIT_STEPS.map((step, i) => (
        <li key={step.title}>
          <strong>{step.title}</strong> {i === 2 ? payStep.replace(/^Pay /, "") : step.rest}
        </li>
      ))}
    </ol>
  );
}

function KitSignFace({
  s,
  bg,
  fg,
  tagline,
  qrSvg,
  slug,
  standName,
  hasLogo,
  photoSrc,
  payLines,
  url,
  qrIn,
  showMascot,
  showFooter,
  payStep,
}: {
  s: Sign;
  bg: string;
  fg: string;
  tagline: string;
  qrSvg: string;
  slug: string;
  standName: string;
  hasLogo: boolean;
  photoSrc: string | null;
  payLines: string[];
  url: string;
  qrIn: number;
  showMascot: boolean;
  showFooter: boolean;
  payStep: string;
}) {
  return (
    <div
      data-kit-sign
      className="relative flex size-full flex-col items-center justify-between text-center"
      style={{
        background: bg,
        color: fg,
        padding: "0.45in",
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
        breakInside: "avoid",
      }}
    >
      <div className="flex w-full flex-col items-center" style={{ gap: "0.08in" }}>
        {hasLogo && (
          // eslint-disable-next-line @next/next/no-img-element -- the owner's logo, served from this site
          <img
            src={`/api/logo/${slug}`}
            alt=""
            style={{ maxHeight: "1.1in", maxWidth: "3in" }}
            className="object-contain"
          />
        )}
        <div className="font-semibold" style={{ fontSize: "36pt", lineHeight: 1.05 }}>
          {s.title}
        </div>
        {tagline && <div style={{ fontSize: "16pt" }}>{tagline}</div>}
        {photoSrc && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            data-sign-photo
            src={photoSrc}
            alt=""
            className="w-full object-cover"
            style={{ height: "1.6in" }}
          />
        )}
      </div>
      <div className="flex flex-col items-center" style={{ gap: "0.1in" }}>
        <QrBlock svg={qrSvg} sizeIn={qrIn} standName={standName} url={url} />
        <div className="font-semibold" style={{ fontSize: "22pt" }}>
          {KIT_CTA}
        </div>
        {s.kitSteps && <StepsList payStep={payStep} />}
      </div>
      <div className="flex flex-col items-center" style={{ gap: "0.05in", fontSize: "13pt" }}>
        {s.showPayments && payLines.length > 0 && <div>Pay directly: {payLines.join(" · ")}</div>}
        {showFooter && s.footer && <div style={{ fontSize: "12pt" }}>{s.footer}</div>}
        {BRAND_DEFAULTS.poweredByAlwaysShows && (
          <div style={{ fontSize: "10pt", opacity: 0.9 }}>{POWERED_BY}</div>
        )}
      </div>
      {showMascot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          data-kit-mascot
          src={KIT_MASCOT_SRC}
          alt=""
          className="absolute"
          style={{ right: "0.25in", bottom: "0.25in", width: "0.9in", height: "0.9in" }}
        />
      )}
    </div>
  );
}

function KitHalfFace({
  s,
  bg,
  fg,
  tagline,
  qrSvg,
  slug,
  standName,
  hasLogo,
  payLines,
  url,
  qrIn,
  showMascot,
  payStep,
}: {
  s: Sign;
  bg: string;
  fg: string;
  tagline: string;
  qrSvg: string;
  slug: string;
  standName: string;
  hasLogo: boolean;
  payLines: string[];
  url: string;
  qrIn: number;
  showMascot: boolean;
  payStep: string;
}) {
  return (
    <div
      data-kit-half
      className="relative flex size-full flex-col"
      style={{
        background: bg,
        color: fg,
        padding: "0.28in",
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
        breakInside: "avoid",
      }}
    >
      <div className="flex min-h-0 flex-1 items-center gap-[0.2in]">
        <div className="flex min-w-0 flex-1 flex-col" style={{ gap: "0.06in" }}>
          {hasLogo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/logo/${slug}`}
              alt=""
              style={{ maxHeight: "0.7in", maxWidth: "2in" }}
              className="object-contain"
            />
          )}
          <div className="font-semibold" style={{ fontSize: "22pt", lineHeight: 1.05 }}>
            {s.title}
          </div>
          {tagline && <div style={{ fontSize: "12pt" }}>{tagline}</div>}
          <div className="font-semibold" style={{ fontSize: "14pt" }}>
            {KIT_CTA}
          </div>
          {s.kitSteps && <StepsList payStep={payStep} compact />}
        </div>
        <QrBlock svg={qrSvg} sizeIn={qrIn} standName={standName} url={url} />
      </div>
      <div style={{ fontSize: "10pt" }}>
        {s.showPayments && payLines.length > 0 && <div>Pay directly: {payLines.join(" · ")}</div>}
        {s.footer && <div>{s.footer}</div>}
        {BRAND_DEFAULTS.poweredByAlwaysShows && <div>{POWERED_BY}</div>}
      </div>
      {showMascot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          data-kit-mascot
          src={KIT_MASCOT_SRC}
          alt=""
          className="absolute"
          style={{ left: "0.18in", bottom: "0.18in", width: "0.6in", height: "0.6in" }}
        />
      )}
    </div>
  );
}

function KitSticker({
  sheet,
  x,
  y,
  qrSvg,
  standName,
  url,
  qrIn,
}: {
  sheet: Sheet;
  x: number;
  y: number;
  qrSvg: string;
  standName: string;
  url: string;
  qrIn: number;
}) {
  const round = sheet.round;
  const large = sheet.id === "avery-5164";
  const stacked = !round;
  const qr = stacked ? Math.min(qrIn, sheet.labelH - (large ? 0.7 : 0.55)) : qrIn;
  return (
    <div
      data-kit-sticker
      className={`absolute flex overflow-hidden bg-white text-black ${round ? "flex-col items-center justify-center rounded-full" : "flex-col items-center justify-center text-center"}`}
      style={{
        left: `${x}in`,
        top: `${y}in`,
        width: `${sheet.labelW}in`,
        height: `${sheet.labelH}in`,
        breakInside: "avoid",
        padding: stacked ? "0.06in" : 0,
      }}
    >
      <div
        data-kit-qr
        data-qr-in={qr}
        style={{ width: `${qr}in`, height: `${qr}in` }}
        className="shrink-0 [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: qrSvg }}
      />
      {!round && (
        <div className="min-w-0 px-[0.04in]" style={{ fontSize: large ? "12pt" : "7.5pt", lineHeight: 1.15 }}>
          <div className="font-semibold">{standName}</div>
          <div>{large ? KIT_CTA : KIT_STICKER_CTA}</div>
        </div>
      )}
      <span className="sr-only">QR code that opens {standName}</span>
      <span className="sr-only">{plainUrl(url)}</span>
    </div>
  );
}

function KitPriceCard({
  item,
  x,
  y,
  w,
  h,
  qrIn,
  standName,
  bg,
  fg,
}: {
  item: KitProduct;
  x: number;
  y: number;
  w: number;
  h: number;
  qrIn: number;
  standName: string;
  bg: string;
  fg: string;
}) {
  return (
    <div
      data-price-card
      className="absolute flex flex-col items-center justify-center text-center"
      style={{
        left: `${x}in`,
        top: `${y}in`,
        width: `${w}in`,
        height: `${h}in`,
        padding: "0.2in",
        background: bg,
        color: fg,
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
        breakInside: "avoid",
      }}
    >
      <div className="font-semibold" style={{ fontSize: "16pt" }}>
        {item.name}
      </div>
      <div style={{ fontSize: "20pt" }}>{formatCents(item.priceCents)}</div>
      {item.note && <div style={{ fontSize: "10pt" }}>{item.note}</div>}
      {item.soldOut && <div style={{ fontSize: "10pt" }}>Sold out</div>}
      <QrBlock svg={item.svg} sizeIn={qrIn} standName={standName} url={item.url} />
    </div>
  );
}

function KitCategoryCard({
  section,
  x,
  y,
  w,
  h,
  qrIn,
  standName,
  bg,
  fg,
}: {
  section: {
    key: string;
    label: string;
    items: KitProduct[];
    url: string;
    svg: string;
  };
  x: number;
  y: number;
  w: number;
  h: number;
  qrIn: number;
  standName: string;
  bg: string;
  fg: string;
}) {
  return (
    <div
      data-price-card
      data-category-card
      className="absolute flex flex-col items-center justify-center text-center"
      style={{
        left: `${x}in`,
        top: `${y}in`,
        width: `${w}in`,
        height: `${h}in`,
        padding: "0.2in",
        background: bg,
        color: fg,
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
        breakInside: "avoid",
      }}
    >
      <div className="font-semibold" style={{ fontSize: "18pt" }}>
        {section.label}
      </div>
      <ul className="mt-1 w-full text-left" style={{ fontSize: "11pt" }}>
        {section.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-2">
            <span>{item.name}</span>
            <span>{formatCents(item.priceCents)}</span>
          </li>
        ))}
      </ul>
      {section.svg && (
        <QrBlock svg={section.svg} sizeIn={qrIn} standName={standName} url={section.url} />
      )}
    </div>
  );
}
