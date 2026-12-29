import type { CSSProperties, ReactNode } from "react";
import { BRAND_DEFAULTS, PAYMENT_TRUST_LINE, POWERED_BY } from "@/lib/brand-defaults";
import type { ResolvedBrand } from "@/lib/branding";

export function brandVars(brand: ResolvedBrand): CSSProperties {
  return {
    ["--brand-primary" as string]: brand.primary,
    ["--brand-accent" as string]: brand.accentStripe,
    ["--brand-surface" as string]: brand.surface,
    ["--brand-header" as string]: brand.headerBg,
    ["--brand-header-fg" as string]: brand.headerFg,
    ["--brand-on-primary" as string]: brand.onPrimary,
    ["--brand-body" as string]: brand.body,
    ["--brand-muted" as string]: brand.muted,
    ["--brand-ring" as string]: brand.ring,
    ["--brand-button" as string]: brand.buttonBg,
    ["--brand-button-fg" as string]: brand.buttonFg,
    ["--primary" as string]: brand.buttonBg,
    ["--primary-foreground" as string]: brand.buttonFg,
    ["--ring" as string]: brand.ring,
    ["--background" as string]: brand.surface,
    ["--foreground" as string]: brand.body,
    ["--muted-foreground" as string]: brand.muted,
    background: brand.surface,
    color: brand.body,
  };
}

export function BuyerHeader({
  brand,
  name,
  tagline,
  logoSrc,
  kicker,
  titleTestId,
}: {
  brand: ResolvedBrand;
  name: string;
  tagline?: string;
  logoSrc?: string | null;
  kicker?: string;
  titleTestId?: string;
}) {
  if (!brand.applied) {
    return (
      <>
        <header className="band-dark px-5 py-5">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            {logoSrc && (
              // eslint-disable-next-line @next/next/no-img-element -- owner logo served from this site
              <img src={logoSrc} alt="" className="size-12 rounded-md bg-white object-contain" />
            )}
            <div>
              {kicker && <p className="text-sm text-muted-foreground">{kicker}</p>}
              <h1 className="text-2xl font-semibold" data-testid={titleTestId}>
                {name}
              </h1>
              {tagline && <p className="text-sm text-muted-foreground">{tagline}</p>}
            </div>
          </div>
        </header>
        <div className="prism-rule" />
      </>
    );
  }
  return (
    <>
      <header className="px-5 py-5" style={{ background: brand.headerBg, color: brand.headerFg }}>
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          {logoSrc && (
            // eslint-disable-next-line @next/next/no-img-element -- owner logo served from this site
            <img src={logoSrc} alt="" className="size-12 rounded-md bg-white object-contain" />
          )}
          <div>
            {kicker && (
              <p className="text-sm" style={{ color: brand.headerFg, opacity: 0.9 }}>
                {kicker}
              </p>
            )}
            <h1 className="text-2xl font-semibold" data-testid={titleTestId}>
              {name}
            </h1>
            {tagline && (
              <p className="text-sm" style={{ color: brand.headerFg, opacity: 0.92 }}>
                {tagline}
              </p>
            )}
          </div>
        </div>
      </header>
      <div className="brand-stripe" style={{ background: brand.accentStripe }} />
    </>
  );
}

export function PoweredBy({ brand }: { brand?: ResolvedBrand }) {
  if (!BRAND_DEFAULTS.poweredByAlwaysShows) return null;
  return (
    <p
      className="px-5 py-4 text-center text-xs"
      style={brand?.applied ? { color: brand.muted } : undefined}
      data-testid="powered-by"
    >
      {POWERED_BY}
    </p>
  );
}

export function PaymentTrust({ brand }: { brand?: ResolvedBrand }) {
  return (
    <p
      className="flex items-center gap-2 text-sm"
      style={brand?.applied ? { color: brand.muted } : undefined}
      data-testid="payment-trust"
    >
      <span aria-hidden="true">🔒</span>
      {PAYMENT_TRUST_LINE}
    </p>
  );
}

export function BrandSurface({
  brand,
  children,
}: {
  brand: ResolvedBrand;
  children: ReactNode;
}) {
  if (!brand.applied) return <>{children}</>;
  return (
    <div className="stand-brand flex min-h-dvh flex-col" style={brandVars(brand)}>
      {children}
    </div>
  );
}
