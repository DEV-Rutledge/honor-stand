"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { PrintPages } from "./label-designer";
import { card, input, label as labelCls } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import { BRAND_DEFAULTS, POWERED_BY } from "@/lib/brand-defaults";
import { contrast, MIN_SIGN_CONTRAST, SIGN_SIZES, SIGN_THEMES, type Sign } from "@/lib/sign";

type Payments = { venmo: string; cashapp: string; paypal: string; square: string; cash: boolean };

function paymentLines(p: Payments): string[] {
  const out: string[] = [];
  if (p.venmo) out.push(`Venmo @${p.venmo}`);
  if (p.cashapp) out.push(`Cash App $${p.cashapp}`);
  if (p.paypal) out.push(`PayPal ${p.paypal}`);
  if (p.square) out.push("Card");
  if (p.cash) out.push("Cash");
  return out;
}

export function SignDesigner({
  slug,
  standUrl,
  qrSvg,
  initial,
  hasLogo,
  hasPhoto,
  photoVersion,
  payments,
  brandBg,
  brandFg,
  brandingSaved,
}: {
  slug: string;
  standUrl: string;
  qrSvg: string;
  initial: Sign;
  hasLogo: boolean;
  hasPhoto: boolean;
  photoVersion: string | null;
  payments: Payments;
  brandBg: string;
  brandFg: string;
  brandingSaved: boolean;
}) {
  const router = useRouter();
  const [s, setS] = useState<Sign>(initial);
  const [overrideOn, setOverrideOn] = useState(Boolean(initial.taglineOverride));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const inherit = brandingSaved && !s.useOwnColors;
  const bg = inherit ? brandBg : s.bg;
  const fg = inherit ? brandFg : s.fg;
  const ratio = contrast(bg, fg);
  const readable = ratio >= MIN_SIGN_CONTRAST;
  const size = SIGN_SIZES.find((z) => z.id === s.size)!;
  const theme = SIGN_THEMES.find((t) => t.bg === s.bg && t.fg === s.fg)?.id ?? "custom";
  const printedTagline = s.taglineOverride.trim() || s.tagline;
  const showPhoto = hasPhoto && s.showPhoto;

  async function save() {
    const r = await call<Sign>("/api/manage/sign", "PUT", {
      ...s,
      taglineOverride: overrideOn ? s.taglineOverride : "",
    });
    setMsg(r.ok ? { ok: true, text: "Sign saved." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }

  const text = (key: "title" | "footer", name: string, max: number, ph: string) => (
    <div>
      <label className={labelCls} htmlFor={`sign-${key}`}>
        {name}
      </label>
      <input
        id={`sign-${key}`}
        className={input}
        value={s[key]}
        maxLength={max}
        placeholder={ph}
        onChange={(e) => setS({ ...s, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <section className={`${card} flex flex-col gap-4 print:hidden`} aria-label="Sign settings">
        <p className="text-sm">
          <Link className="underline underline-offset-4" href="/manage/branding">
            Change logo and colors in Branding
          </Link>
        </p>
        {text("title", "Title line", 40, "Sunny Acres Farm Stand")}
        {text("footer", "Footer line (optional)", 80, "Thank you for supporting our farm")}

        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={overrideOn}
            onChange={(e) => {
              setOverrideOn(e.target.checked);
              setS({ ...s, taglineOverride: e.target.checked ? s.taglineOverride || s.tagline : "" });
            }}
          />
          Different tagline on the sign
        </label>
        {overrideOn && (
          <div>
            <label className={labelCls} htmlFor="sign-tagline-override">
              Sign tagline
            </label>
            <input
              id="sign-tagline-override"
              className={input}
              value={s.taglineOverride}
              maxLength={80}
              onChange={(e) => setS({ ...s, taglineOverride: e.target.value })}
            />
          </div>
        )}

        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={s.useOwnColors}
            onChange={(e) => setS({ ...s, useOwnColors: e.target.checked })}
          />
          Use different colors for the sign
        </label>

        {s.useOwnColors && (
          <div>
            <label className={labelCls} htmlFor="sign-theme">
              Colors
            </label>
            <select
              id="sign-theme"
              className={input}
              value={theme}
              onChange={(e) => {
                const t = SIGN_THEMES.find((x) => x.id === e.target.value);
                if (t) setS({ ...s, bg: t.bg, fg: t.fg, useOwnColors: true });
              }}
            >
              {SIGN_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              {theme === "custom" && <option value="custom">Custom</option>}
            </select>
            <div className="mt-2 flex flex-wrap gap-4 text-sm">
              <label className="flex min-h-11 items-center gap-2">
                Background
                <input
                  type="color"
                  className="h-11 w-14"
                  value={s.bg}
                  onChange={(e) => setS({ ...s, bg: e.target.value, useOwnColors: true })}
                  aria-label="Background color"
                />
              </label>
              <label className="flex min-h-11 items-center gap-2">
                Text
                <input
                  type="color"
                  className="h-11 w-14"
                  value={s.fg}
                  onChange={(e) => setS({ ...s, fg: e.target.value, useOwnColors: true })}
                  aria-label="Text color"
                />
              </label>
            </div>
            {!readable && (
              <p role="alert" className="text-sm font-medium text-[#8a1c14]">
                Those colors are too close to read from a distance ({ratio.toFixed(1)}:1, needs{" "}
                {MIN_SIGN_CONTRAST}:1).
              </p>
            )}
          </div>
        )}

        <div>
          <label className={labelCls} htmlFor="sign-size">
            Size
          </label>
          <select
            id="sign-size"
            className={input}
            value={s.size}
            onChange={(e) => setS({ ...s, size: e.target.value as Sign["size"] })}
          >
            {SIGN_SIZES.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={s.showPayments}
              onChange={(e) => setS({ ...s, showPayments: e.target.checked })}
            />
            Show how to pay directly (Venmo @name, Cash App $tag…)
          </label>
          {hasPhoto && (
            <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={s.showPhoto}
                onChange={(e) => setS({ ...s, showPhoto: e.target.checked })}
              />
              Show the sign photo
            </label>
          )}
        </div>

        {msg && (
          <p
            role={msg.ok ? "status" : "alert"}
            className={`font-medium ${msg.ok ? "" : "text-[#8a1c14]"}`}
          >
            {msg.text}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button onClick={save} disabled={!readable || !s.title.trim()}>
            Save sign
          </Button>
          <Button
            variant="outline"
            size="default"
            onClick={() => window.print()}
            disabled={!readable}
          >
            Print sign
          </Button>
        </div>
      </section>

      <PrintPages sheet={{ pageW: size.w, pageH: size.h }} pages={1}>
        {() =>
          s.size === "tent" ? (
            <>
              <div className="absolute inset-x-0 top-0 h-1/2 rotate-180">
                <SignFace
                  s={s}
                  bg={bg}
                  fg={fg}
                  tagline={printedTagline}
                  qrSvg={qrSvg}
                  slug={slug}
                  hasLogo={hasLogo}
                  photoSrc={showPhoto ? `/api/sign-photo/${slug}?v=${photoVersion ?? "1"}` : null}
                  payLines={paymentLines(payments)}
                  url={standUrl}
                  compact
                />
              </div>
              <div
                className="absolute inset-x-0 top-1/2 border-t border-dashed border-gray-400"
                aria-hidden
              />
              <div className="absolute inset-x-0 bottom-0 h-1/2">
                <SignFace
                  s={s}
                  bg={bg}
                  fg={fg}
                  tagline={printedTagline}
                  qrSvg={qrSvg}
                  slug={slug}
                  hasLogo={hasLogo}
                  photoSrc={showPhoto ? `/api/sign-photo/${slug}?v=${photoVersion ?? "1"}` : null}
                  payLines={paymentLines(payments)}
                  url={standUrl}
                  compact
                />
              </div>
            </>
          ) : (
            <SignFace
              s={s}
              bg={bg}
              fg={fg}
              tagline={printedTagline}
              qrSvg={qrSvg}
              slug={slug}
              hasLogo={hasLogo}
              photoSrc={showPhoto ? `/api/sign-photo/${slug}?v=${photoVersion ?? "1"}` : null}
              payLines={paymentLines(payments)}
              url={standUrl}
              compact={size.w < 6}
            />
          )
        }
      </PrintPages>
    </div>
  );
}

function SignFace({
  s,
  bg,
  fg,
  tagline,
  qrSvg,
  slug,
  hasLogo,
  photoSrc,
  payLines,
  url,
  compact,
}: {
  s: Sign;
  bg: string;
  fg: string;
  tagline: string;
  qrSvg: string;
  slug: string;
  hasLogo: boolean;
  photoSrc: string | null;
  payLines: string[];
  url: string;
  compact: boolean;
}) {
  const k = compact ? 0.62 : 1;
  return (
    <div
      data-sign
      className="flex size-full flex-col items-center justify-between text-center"
      style={{
        background: bg,
        color: fg,
        padding: `${0.45 * k}in`,
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
      }}
    >
      <div className="flex w-full flex-col items-center" style={{ gap: `${0.08 * k}in` }}>
        {hasLogo && (
          // eslint-disable-next-line @next/next/no-img-element -- the owner's logo, served from this site
          <img
            src={`/api/logo/${slug}`}
            alt=""
            style={{ maxHeight: `${1.1 * k}in`, maxWidth: `${3 * k}in` }}
            className="object-contain"
          />
        )}
        <div
          data-sign-title
          className="font-semibold"
          style={{ fontSize: `${40 * k}pt`, lineHeight: 1.05 }}
        >
          {s.title}
        </div>
        {tagline && <div style={{ fontSize: `${18 * k}pt` }}>{tagline}</div>}
        {photoSrc && (
          // Photo band sits under the header, never behind text.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            data-sign-photo
            src={photoSrc}
            alt=""
            className="w-full object-cover"
            style={{ height: `${1.6 * k}in` }}
          />
        )}
      </div>
      <div className="flex flex-col items-center" style={{ gap: `${0.1 * k}in` }}>
        <div className="bg-white" style={{ padding: `${0.12 * k}in`, border: "2px solid #000" }}>
          <div
            data-sign-qr
            style={{ width: `${3.6 * k}in`, height: `${3.6 * k}in` }}
            className="[&_svg]:size-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
        </div>
        <div className="font-semibold" style={{ fontSize: `${24 * k}pt` }}>
          Scan to shop &amp; pay
        </div>
        <div style={{ fontSize: `${11 * k}pt`, opacity: 0.9 }}>
          {url.replace(/^https?:\/\//, "")}
        </div>
      </div>
      <div
        className="flex flex-col items-center"
        style={{ gap: `${0.05 * k}in`, fontSize: `${14 * k}pt` }}
      >
        {s.showPayments && payLines.length > 0 && <div>Pay directly: {payLines.join(" · ")}</div>}
        {s.footer && <div style={{ fontSize: `${13 * k}pt` }}>{s.footer}</div>}
        {BRAND_DEFAULTS.poweredByAlwaysShows && (
          <div style={{ fontSize: `${10 * k}pt`, opacity: 0.9 }}>{POWERED_BY}</div>
        )}
      </div>
    </div>
  );
}
