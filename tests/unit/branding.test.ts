import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { fromPglite, migrate } from "@/db";
import { MIGRATIONS } from "@/db/migrations";
import {
  BRAND_PRESETS,
  brandingSaved,
  contrastNotes,
  EMPTY_BRANDING,
  headerReadable,
  ownerAccentColor,
  parseBranding,
  pickText,
  resolveBrand,
} from "@/lib/branding";
import { BRAND_DEFAULTS, FARM } from "@/lib/brand-defaults";
import { contrast, defaultSign, SIGN_THEMES } from "@/lib/sign";
import { createStand, saveBranding, standBySlug } from "@/services/stands";
import { freshDb } from "./db";

describe("brand defaults", () => {
  it("keeps the branding defaults in one config spot", () => {
    expect(BRAND_DEFAULTS.ownerAppKeepsCurrentLook).toBe(false);
    expect(BRAND_DEFAULTS.poweredByAlwaysShows).toBe(true);
    expect(BRAND_DEFAULTS.unsavedStandsKeepCurrentLook).toBe(true);
  });
});

describe("owner app farm-stand accent", () => {
  it("uses tomato until the farmer saves branding", () => {
    expect(ownerAccentColor(EMPTY_BRANDING, defaultSign("Sunny Acres"), false)).toBe(FARM.tomato);
  });

  it("uses the farmer's saved main color as the owner accent", () => {
    const branding = parseBranding({
      preset: "barn-red",
      primary: "#7a1f1f",
      accent: FARM.butter,
      surface: FARM.cream,
      saved: true,
    });
    expect(ownerAccentColor(branding, defaultSign("Sunny Acres"), false)).toBe("#7a1f1f");
  });
});

describe("existing stands keep today's look until branding is saved", () => {
  it("treats empty branding as unsaved", () => {
    expect(parseBranding({})).toMatchObject({ saved: false });
    expect(brandingSaved(EMPTY_BRANDING)).toBe(false);
    expect(
      parseBranding(
        JSON.stringify({
          preset: "stand-green",
          primary: "#2f5d3a",
          accent: "#b23a2a",
          surface: "#f6f0e1",
          saved: true,
        }),
      ),
    ).toMatchObject({ saved: true, preset: "stand-green", primary: "#2f5d3a" });
    expect(
      parseBranding(
        JSON.stringify(
          JSON.stringify({
            preset: "barn-red",
            primary: "#7a1f1f",
            accent: "#f3d98b",
            surface: "#f6f0e1",
            saved: true,
          }),
        ),
      ),
    ).toMatchObject({ saved: true, preset: "barn-red" });
  });

  it("resolves unsaved stands to the legacy Prism look", () => {
    const r = resolveBrand({
      branding: parseBranding({}),
      sign: defaultSign("Sunny Acres"),
      hasPhoto: false,
    });
    expect(r.applied).toBe(false);
    expect(r.look).toBe("legacy");
    expect(r.headerBg).toBe("#232326");
    expect(r.buyerTagline).toBe("Add what you took, then check out.");
    expect(r.signBg).toBe("#ffffff");
  });

  it("does not apply Stand green to a newly created stand until the farmer saves", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, {
      name: "Riverbend Eggs",
      timeZone: "America/Chicago",
      clientId: "9.9.9.9",
    });
    const loaded = await standBySlug(db, stand.slug);
    expect(loaded?.branding.saved).toBe(false);
    const r = resolveBrand({
      branding: loaded!.branding,
      sign: loaded!.sign,
      hasPhoto: false,
    });
    expect(r.look).toBe("legacy");
  });
});

describe("brand inheritance and overrides", () => {
  const saved = parseBranding({
    preset: "stand-green",
    primary: FARM.fieldGreen,
    accent: FARM.tomato,
    surface: FARM.cream,
    saved: true,
  });

  it("uses the shared tagline on the buyer page and the sign", () => {
    const sign = { ...defaultSign("Sunny Acres"), tagline: "Fresh eggs and honey" };
    const r = resolveBrand({ branding: saved, sign, hasPhoto: false });
    expect(r.buyerTagline).toBe("Fresh eggs and honey");
    expect(r.signTagline).toBe("Fresh eggs and honey");
    expect(r.signBg).toBe(FARM.fieldGreen);
    expect(r.signFg).toBe(pickText(FARM.fieldGreen));
  });

  it("lets a sign tagline override change only the sign", () => {
    const sign = {
      ...defaultSign("Sunny Acres"),
      tagline: "Fresh eggs and honey",
      taglineOverride: "Scan to shop",
    };
    const r = resolveBrand({ branding: saved, sign, hasPhoto: false });
    expect(r.buyerTagline).toBe("Fresh eggs and honey");
    expect(r.signTagline).toBe("Scan to shop");
  });

  it("keeps sign-only colors when the override is on", () => {
    const sign = {
      ...defaultSign("Sunny Acres"),
      useOwnColors: true,
      bg: "#7a1f1f",
      fg: "#ffffff",
    };
    const r = resolveBrand({ branding: saved, sign, hasPhoto: false });
    expect(r.signBg).toBe("#7a1f1f");
    expect(r.signFg).toBe("#ffffff");
    expect(r.headerBg).toBe(FARM.fieldGreen);
  });

  it("falls back when a custom header color is too light", () => {
    const branding = parseBranding({
      preset: "custom",
      primary: "#8a8a8a",
      accent: FARM.tomato,
      surface: FARM.cream,
      saved: true,
    });
    expect(headerReadable("#8a8a8a")).toBe(false);
    const r = resolveBrand({ branding, sign: defaultSign("Sunny Acres"), hasPhoto: false });
    expect(r.applied).toBe(true);
    expect(contrast(r.headerFg, r.headerBg)).toBeGreaterThanOrEqual(4.5);
    expect(r.warning).toBeTruthy();
  });
});

describe("presets and contrast", () => {
  it.each(SIGN_THEMES.map((t) => [t.name, t] as const))("%s sign preset reaches 7:1", (_n, t) => {
    expect(contrast(t.bg, t.fg)).toBeGreaterThanOrEqual(7);
  });

  it("no longer lists Prism purple or Charcoal", () => {
    expect(SIGN_THEMES.map((t) => t.name)).not.toContain("Prism purple");
    expect(SIGN_THEMES.map((t) => t.name)).not.toContain("Charcoal");
    expect(SIGN_THEMES.some((t) => t.id === "stand-green")).toBe(true);
  });

  it.each(BRAND_PRESETS.map((p) => [p.name, p] as const))(
    "%s brand preset keeps header and body text at 4.5:1",
    (_n, p) => {
      const r = resolveBrand({
        branding: parseBranding({ ...p, preset: p.id, saved: true }),
        sign: defaultSign("Sample Stand"),
        hasPhoto: false,
      });
      expect(contrast(r.headerFg, r.headerBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(r.body, r.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(r.buttonFg, r.buttonBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastNotes(p.primary, p.accent, p.surface).length).toBeGreaterThan(0);
    },
  );

  it("saves branding and then applies it", async () => {
    const db = await freshDb();
    const { stand } = await createStand(db, {
      name: "Hilltop Flowers",
      timeZone: "America/Chicago",
      clientId: "8.8.8.8",
    });
    const next = await saveBranding(db, stand, {
      name: "Hilltop Flowers",
      tagline: "Cut this morning",
      taglineOverride: "",
      branding: {
        preset: "barn-red",
        primary: "#7a1f1f",
        accent: FARM.butter,
        surface: FARM.cream,
        saved: true,
      },
      useOwnColors: false,
    });
    expect(next.branding.saved).toBe(true);
    expect(next.sign.tagline).toBe("Cut this morning");
    const r = resolveBrand({ branding: next.branding, sign: next.sign, hasPhoto: false });
    expect(r.look).toBe("brand");
    expect(r.headerBg).toBe("#7a1f1f");
  });
});

describe("migration 003_stand_branding", () => {
  it("is additive and turns on the sign color override for non-default signs", async () => {
    const pg = new PGlite();
    const db = fromPglite(pg as never);
    await db.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const brandingAt = MIGRATIONS.findIndex((x) => x.name === "003_stand_branding");
    for (const m of MIGRATIONS.slice(0, brandingAt)) {
      for (const stmt of m.sql
        .split(/;\s*$/m)
        .map((s) => s.trim())
        .filter(Boolean))
        await db.query(stmt);
      await db.query("insert into schema_migrations (name) values ($1)", [m.name]);
    }
    await db.query(
      `insert into stands (id, slug, name, time_zone, owner_key_hash, payments, sign)
       values
         ('11111111-1111-1111-1111-111111111111', 'prism-stand', 'Prism Stand', 'America/Chicago', 'hash', '{}', $1),
         ('22222222-2222-2222-2222-222222222222', 'plain-stand', 'Plain Stand', 'America/Chicago', 'hash', '{}', $2)`,
      [
        JSON.stringify({
          title: "Prism Stand",
          tagline: "Keep me",
          footer: "",
          bg: "#4c3390",
          fg: "#ffffff",
          showPayments: true,
          size: "letter",
        }),
        JSON.stringify({
          title: "Plain Stand",
          tagline: "",
          footer: "",
          bg: "#ffffff",
          fg: "#111111",
          showPayments: true,
          size: "letter",
        }),
      ],
    );
    await migrate(db);
    const rows = await db.query<{ slug: string; sign: { bg: string; useOwnColors?: boolean }; branding: unknown }>(
      "select slug, sign, branding from stands order by slug",
    );
    const plain = rows.find((r) => r.slug === "plain-stand")!;
    const prism = rows.find((r) => r.slug === "prism-stand")!;
    expect(plain.branding).toEqual({});
    expect(plain.sign.useOwnColors).toBeUndefined();
    expect(prism.sign.bg).toBe("#4c3390");
    expect(prism.sign.useOwnColors).toBe(true);
    const cols = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'stands'",
    );
    expect(cols.map((c) => c.column_name)).toEqual(
      expect.arrayContaining(["branding", "sign_photo", "sign_photo_type", "sign_photo_updated_at"]),
    );
  });
});
