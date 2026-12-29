"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { call } from "./api";
import { card, input, label as labelCls } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import {
  BRAND_PRESETS,
  contrastNotes,
  DEFAULT_SAVED_BRANDING,
  resolveBrand,
  type Branding,
} from "@/lib/branding";
import { MAX_LOGO_BYTES, type Sign } from "@/lib/sign";
import { prepareSignPhoto } from "@/lib/photo-client";

type Props = {
  slug: string;
  name: string;
  sign: Sign;
  branding: Branding;
  hasLogo: boolean;
  hasSignPhoto: boolean;
  photoVersion: string | null;
};

export function BrandingEditor(props: Props) {
  const router = useRouter();
  const [name, setName] = useState(props.name);
  const [tagline, setTagline] = useState(props.sign.tagline);
  const [overrideOn, setOverrideOn] = useState(Boolean(props.sign.taglineOverride));
  const [taglineOverride, setTaglineOverride] = useState(props.sign.taglineOverride);
  const [branding, setBranding] = useState<Branding>(props.branding);
  const [custom, setCustom] = useState(props.branding.preset === "custom" || !props.branding.saved);
  const [logoVersion, setLogoVersion] = useState(props.hasLogo ? 1 : 0);
  const [photoVersion, setPhotoVersion] = useState(props.hasSignPhoto ? props.photoVersion ?? "1" : "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [comingSoon, setComingSoon] = useState(false);
  const [saving, setSaving] = useState(false);

  const savedOverride = props.sign.taglineOverride;
  const draftOverride = overrideOn ? taglineOverride : "";
  const dirty =
    !props.branding.saved ||
    name !== props.name ||
    tagline !== props.sign.tagline ||
    draftOverride !== savedOverride ||
    branding.preset !== props.branding.preset ||
    branding.primary !== props.branding.primary ||
    branding.accent !== props.branding.accent ||
    branding.surface !== props.branding.surface;

  const resolved = useMemo(() => {
    const previewSign: Sign = {
      ...props.sign,
      title: name.slice(0, 40) || props.sign.title,
      tagline,
      taglineOverride: overrideOn ? taglineOverride : "",
    };
    return resolveBrand({
      branding: { ...branding, saved: true },
      sign: previewSign,
      hasPhoto: Boolean(photoVersion),
    });
  }, [branding, name, tagline, overrideOn, taglineOverride, photoVersion, props.sign]);
  const notes = contrastNotes(branding.primary, branding.accent, branding.surface);

  function applyPreset(id: string) {
    const p = BRAND_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setCustom(false);
    setBranding({
      preset: p.id,
      primary: p.primary,
      accent: p.accent,
      surface: p.surface,
      saved: true,
    });
  }

  async function save() {
    setSaving(true);
    const r = await call("/api/manage/branding", "PUT", {
      name,
      tagline,
      taglineOverride: overrideOn ? taglineOverride : "",
      branding: { ...branding, saved: true, preset: custom ? "custom" : branding.preset },
      useOwnColors: props.sign.useOwnColors,
      showPhoto: props.sign.showPhoto,
    });
    setSaving(false);
    setMsg(r.ok ? { ok: true, text: "Branding saved." } : { ok: false, text: r.error });
    if (r.ok) {
      setBranding({ ...branding, saved: true, preset: custom ? "custom" : branding.preset });
      router.refresh();
    }
  }

  async function reset() {
    if (!window.confirm("Reset colors, the sign tagline override, and the sign photo? Your logo stays unless you remove it."))
      return;
    const r = await call("/api/manage/branding", "POST", { action: "reset" });
    if (r.ok) {
      setPhotoVersion("");
      setBranding(DEFAULT_SAVED_BRANDING);
      setCustom(false);
      setOverrideOn(false);
      setTaglineOverride("");
      setMsg({ ok: true, text: "Reset to Honor Stand defaults." });
      router.refresh();
    } else setMsg({ ok: false, text: r.error });
  }

  async function uploadLogo(file: File) {
    if (file.size > MAX_LOGO_BYTES) return setMsg({ ok: false, text: "Logos can be up to 300 KB" });
    const r = await call("/api/manage/logo", "PUT", file);
    if (r.ok) {
      setLogoVersion((v) => v + 1);
      setMsg({ ok: true, text: "Logo added." });
    } else setMsg({ ok: false, text: r.error });
  }

  async function uploadPhoto(file: File) {
    try {
      const blob = await prepareSignPhoto(file);
      const r = await call("/api/manage/sign-photo", "PUT", blob);
      if (r.ok) {
        setPhotoVersion(String(Date.now()));
        setMsg({ ok: true, text: "Sign photo added." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not read that photo" });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section className={`${card} flex flex-col gap-4`} aria-label="Stand identity">
        <div>
          <label className={labelCls} htmlFor="brand-name">
            Stand name
          </label>
          <input
            id="brand-name"
            className={input}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="brand-tagline">
            Tagline (optional)
          </label>
          <input
            id="brand-tagline"
            className={input}
            value={tagline}
            maxLength={80}
            placeholder="Fresh eggs, honey and flowers"
            onChange={(e) => setTagline(e.target.value)}
          />
          <p className="mt-1 text-sm text-muted-foreground">
            Shown on the buyer page and the printed sign.
          </p>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={overrideOn}
            onChange={(e) => setOverrideOn(e.target.checked)}
          />
          Different tagline on the sign
        </label>
        {overrideOn && (
          <div>
            <label className={labelCls} htmlFor="brand-tagline-override">
              Sign tagline
            </label>
            <input
              id="brand-tagline-override"
              className={input}
              value={taglineOverride}
              maxLength={80}
              onChange={(e) => setTaglineOverride(e.target.value)}
            />
          </div>
        )}
      </section>

      <section className={`${card} flex flex-col gap-3`} aria-label="Logo">
        <label className={labelCls} htmlFor="brand-logo">
          Logo (PNG, JPG or WebP, up to 300 KB)
        </label>
        <p className="text-sm text-muted-foreground">Square or wide both work.</p>
        <input
          id="brand-logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="text-sm"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void uploadLogo(f);
          }}
        />
        {logoVersion > 0 && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/logo/${props.slug}?v=${logoVersion}`}
              alt=""
              className="h-12 w-auto rounded-md bg-white object-contain"
            />
            <Button
              variant="outline"
              onClick={async () => {
                const r = await call("/api/manage/logo", "DELETE");
                if (r.ok) setLogoVersion(0);
              }}
            >
              Remove logo
            </Button>
          </div>
        )}
        <div>
          <p className="text-sm font-medium">No logo yet?</p>
          <Button
            type="button"
            variant="outline"
            className="mt-2"
            disabled
            aria-disabled="true"
            onClick={() => setComingSoon(true)}
          >
            Logo design · coming soon
          </Button>
          {comingSoon && (
            <p role="status" className="mt-1 text-sm">
              Coming soon
            </p>
          )}
        </div>
      </section>

      <section className={`${card} flex flex-col gap-3`} aria-label="Colors">
        <p className="font-medium">Colors</p>
        <div className="flex flex-wrap gap-2">
          {BRAND_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm ${
                !custom && branding.preset === p.id ? "border-primary" : ""
              }`}
              onClick={() => applyPreset(p.id)}
            >
              <span
                className="size-5 rounded-full border"
                style={{ background: p.primary }}
                aria-hidden
              />
              {p.name}
            </button>
          ))}
          <button
            type="button"
            className={`min-h-11 rounded-md border px-3 text-sm ${custom ? "border-primary" : ""}`}
            onClick={() => {
              setCustom(true);
              setBranding({ ...branding, preset: "custom", saved: true });
            }}
          >
            Use my own
          </button>
        </div>
        {custom && (
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["primary", "Main color"],
                ["accent", "Accent (optional)"],
                ["surface", "Page tint (optional)"],
              ] as const
            ).map(([key, title]) => (
              <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                {title}
                <input
                  type="color"
                  className="h-11 w-14"
                  value={branding[key]}
                  aria-label={title}
                  onChange={(e) =>
                    setBranding({
                      ...branding,
                      preset: "custom",
                      [key]: e.target.value,
                      saved: true,
                    })
                  }
                />
              </label>
            ))}
          </div>
        )}
        <ul className="text-sm text-muted-foreground">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        {resolved.warning && (
          <p role="status" className="text-sm font-medium">
            {resolved.warning}
          </p>
        )}
      </section>

      <section className={`${card} flex flex-col gap-3`} aria-label="Sign photo">
        <label className={labelCls} htmlFor="brand-photo">
          Sign photo (optional, print only)
        </label>
        <p className="text-sm text-muted-foreground">
          We shrink it on your phone and remove location data before upload. The photo saves as soon
          as you upload it. Colors, name and tagline need Save branding.
        </p>
        <input
          id="brand-photo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="text-sm"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void uploadPhoto(f);
          }}
        />
        {photoVersion && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/sign-photo/${props.slug}?v=${photoVersion}`}
              alt=""
              className="h-16 w-28 rounded-md object-cover"
            />
            <Button
              variant="outline"
              onClick={async () => {
                const r = await call("/api/manage/sign-photo", "DELETE");
                if (r.ok) setPhotoVersion("");
              }}
            >
              Remove photo
            </Button>
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2" aria-label="Live previews">
        <p className="md:col-span-2 text-sm text-muted-foreground">
          Preview only. The buyer page and printed sign keep the current look until you save.
        </p>
        <div>
          <h2 className="mb-2 font-semibold">Buyer page</h2>
          <div
            className="mx-auto w-full max-w-[390px] overflow-hidden rounded-lg border"
            style={{ background: resolved.surface, color: resolved.body }}
            data-testid="preview-buyer"
          >
            <div className="px-4 py-4" style={{ background: resolved.headerBg, color: resolved.headerFg }}>
              <p className="text-lg font-semibold">{name || "Your stand"}</p>
              <p className="text-sm">{tagline.trim() || "Add what you took, then check out."}</p>
            </div>
            <div className="h-1" style={{ background: resolved.accentStripe }} />
            <div className="p-4">
              <div
                className="flex h-14 items-center justify-center rounded-lg font-semibold"
                style={{ background: resolved.buttonBg, color: resolved.buttonFg }}
              >
                Check out
              </div>
            </div>
          </div>
        </div>
        <div>
          <h2 className="mb-2 font-semibold">Printed sign</h2>
          <div
            className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-lg p-4 text-center"
            style={{ background: resolved.signBg, color: resolved.signFg }}
            data-testid="preview-sign"
          >
            <p className="text-xl font-semibold">{name || "Your stand"}</p>
            {(overrideOn ? taglineOverride : tagline) && (
              <p>{overrideOn ? taglineOverride : tagline}</p>
            )}
            {photoVersion && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/sign-photo/${props.slug}?v=${photoVersion}`}
                alt=""
                className="h-16 w-full object-cover"
              />
            )}
            <div className="size-16 border-2 border-black bg-white" aria-hidden />
          </div>
        </div>
      </section>

      {dirty && (
        <p role="status" className="font-medium" data-testid="unsaved-branding">
          Unsaved changes
        </p>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`font-medium ${msg.ok ? "" : "text-[#8a1c14]"}`}>
          {msg.text}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button onClick={save} disabled={!name.trim() || !dirty || saving}>
          {saving ? "Saving…" : "Save branding"}
        </Button>
        <Button variant="outline" onClick={reset}>
          Reset to Honor Stand defaults
        </Button>
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/manage/print?tab=sign">
          Print the sign
        </Link>
      </div>
    </div>
  );
}
