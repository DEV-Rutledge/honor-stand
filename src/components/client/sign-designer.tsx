"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { PrintPages } from "./label-designer";
import { card, input, label as labelCls } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import {
  contrast,
  MAX_LOGO_BYTES,
  MIN_SIGN_CONTRAST,
  SIGN_SIZES,
  SIGN_THEMES,
  type Sign,
} from "@/lib/sign";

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
  payments,
}: {
  slug: string;
  standUrl: string;
  qrSvg: string;
  initial: Sign;
  hasLogo: boolean;
  payments: Payments;
}) {
  const router = useRouter();
  const [s, setS] = useState<Sign>(initial);
  const [logoVersion, setLogoVersion] = useState(hasLogo ? 1 : 0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ratio = contrast(s.bg, s.fg);
  const readable = ratio >= MIN_SIGN_CONTRAST;
  const size = SIGN_SIZES.find((z) => z.id === s.size)!;
  const theme = SIGN_THEMES.find((t) => t.bg === s.bg && t.fg === s.fg)?.id ?? "custom";

  async function save() {
    const r = await call<Sign>("/api/manage/sign", "PUT", s);
    setMsg(r.ok ? { ok: true, text: "Sign saved." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }

  async function upload(file: File) {
    if (file.size > MAX_LOGO_BYTES) return setMsg({ ok: false, text: "Logos can be up to 300 KB" });
    const r = await call("/api/manage/logo", "PUT", file);
    if (r.ok) {
      setLogoVersion((v) => v + 1);
      setMsg({ ok: true, text: "Logo added." });
    } else setMsg({ ok: false, text: r.error });
  }

  async function removeLogo() {
    const r = await call("/api/manage/logo", "DELETE");
    if (r.ok) setLogoVersion(0);
  }

  const text = (key: "title" | "tagline" | "footer", name: string, max: number, ph: string) => (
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
        {text("title", "Title line", 40, "Sunny Acres Farm Stand")}
        {text("tagline", "Tagline (optional)", 80, "Fresh eggs, honey and flowers")}
        {text("footer", "Footer line (optional)", 80, "Thank you for supporting our farm")}

        <div className="grid gap-3 sm:grid-cols-2">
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
                if (t) setS({ ...s, bg: t.bg, fg: t.fg });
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
                  onChange={(e) => setS({ ...s, bg: e.target.value })}
                  aria-label="Background color"
                />
              </label>
              <label className="flex min-h-11 items-center gap-2">
                Text
                <input
                  type="color"
                  className="h-11 w-14"
                  value={s.fg}
                  onChange={(e) => setS({ ...s, fg: e.target.value })}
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
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className={`${labelCls} mb-0`} htmlFor="logo">
            Logo (PNG, JPG or WebP, up to 300 KB)
          </label>
          <input
            id="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="text-sm"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          {logoVersion > 0 && (
            <Button variant="outline" onClick={removeLogo}>
              Remove logo
            </Button>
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
                  qrSvg={qrSvg}
                  slug={slug}
                  logoVersion={logoVersion}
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
                  qrSvg={qrSvg}
                  slug={slug}
                  logoVersion={logoVersion}
                  payLines={paymentLines(payments)}
                  url={standUrl}
                  compact
                />
              </div>
            </>
          ) : (
            <SignFace
              s={s}
              qrSvg={qrSvg}
              slug={slug}
              logoVersion={logoVersion}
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
  qrSvg,
  slug,
  logoVersion,
  payLines,
  url,
  compact,
}: {
  s: Sign;
  qrSvg: string;
  slug: string;
  logoVersion: number;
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
        background: s.bg,
        color: s.fg,
        padding: `${0.45 * k}in`,
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
      }}
    >
      <div className="flex flex-col items-center" style={{ gap: `${0.08 * k}in` }}>
        {logoVersion > 0 && (
          // eslint-disable-next-line @next/next/no-img-element -- the owner's logo, served from this site
          <img
            src={`/api/logo/${slug}?v=${logoVersion}`}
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
        {s.tagline && <div style={{ fontSize: `${18 * k}pt` }}>{s.tagline}</div>}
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
      </div>
    </div>
  );
}
