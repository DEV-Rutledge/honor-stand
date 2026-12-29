import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BrandSurface, BuyerHeader, PaymentTrust, PoweredBy } from "@/components/brand-frame";
import { Shop } from "@/components/client/shop";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { DEMO_ALIAS_SLUG, DEMO_BANNER, DEMO_SLUG } from "@/lib/demo";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import { enabledMethods, METHOD_LABEL, NEEDS_MANUAL_NOTE } from "@/lib/payments";
import { preordersLiveForStand } from "@/lib/preorder-flag";
import { cleanupDemoInvoices } from "@/services/demo";
import { publicCatalog, reservedForProduct } from "@/services/preorders";
import { isSoldOut, listProducts } from "@/services/products";
import { cardReady, getStandStripe } from "@/services/stand-stripe";
import { standBySlug } from "@/services/stands";

export const dynamic = "force-dynamic"; // prices are always today's

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) {
    return { title: "Sunny Acres Farm Stand · Honor Stand", robots: { index: false } };
  }
  const stand = await standBySlug(await getDb(), slug);
  return {
    title: stand ? `${stand.name} · Honor Stand` : "Stand not found",
    robots: { index: false },
  };
}

export default async function StandPage({ params }: PageProps<"/s/[slug]">) {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) redirect(`/s/${DEMO_SLUG}`);
  const db = await getDb();
  const stand = await standBySlug(db, slug);
  if (!stand) notFound();
  if (stand.isDemo) await cleanupDemoInvoices(db, stand.id);
  const products = await listProducts(db, stand.id);
  const cards = !stand.isDemo && cardReady(await getStandStripe(db, stand.id));
  const livePreorders = preordersLiveForStand(stand);
  const catalog = livePreorders ? await publicCatalog(db, stand) : [];
  const items = [];
  for (const p of products) {
    let stock = p.stock;
    if (livePreorders && stock !== null) {
      stock = Math.max(0, stock - (await reservedForProduct(db, stand.id, p.id)));
    }
    items.push({
      id: p.id,
      name: p.name,
      priceCents: p.priceCents,
      note: p.note,
      soldOut: isSoldOut({ ...p, stock }),
    });
  }
  const methods = enabledMethods(stand.payments).map((m) => ({
    method: m,
    label: METHOD_LABEL[m],
    manualNote: NEEDS_MANUAL_NOTE[m],
  }));
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });
  const logoSrc = stand.hasLogo ? `/api/logo/${stand.slug}` : null;

  return (
    <BrandSurface brand={brand}>
      <BuyerHeader
        brand={brand}
        name={stand.name}
        tagline={brand.applied ? brand.buyerTagline : "Add what you took, then check out."}
        logoSrc={logoSrc}
      />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-5">
        {stand.isDemo && (
          <p
            role="status"
            className="mb-4 rounded-lg border-2 px-4 py-3 text-base font-medium"
            style={{ borderColor: brand.applied ? brand.accentStripe : "var(--primary)" }}
          >
            {DEMO_BANNER}
          </p>
        )}
        <div className="mb-4">
          <PaymentTrust brand={brand} />
        </div>
        {catalog.length > 0 && (
          <p className="mb-4">
            <a
              className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
              href={`/s/${stand.slug}/preorder`}
            >
              Preorder
            </a>
          </p>
        )}
        {items.length === 0 ? (
          <p className="text-lg">This stand hasn&apos;t listed anything yet.</p>
        ) : (
          <Shop
            slug={stand.slug}
            items={items}
            cardReady={cards}
            saveCardEnabled={PAY_DEFAULTS.saveCardEnabled && !stand.isDemo}
            payments={stand.payments}
            methods={methods}
            demo={stand.isDemo}
          />
        )}
        <p className="mt-4">
          <Link
            href={`/s/${stand.slug}/today`}
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
          >
            Share what&apos;s here today
          </Link>
        </p>
        <PoweredBy brand={brand} />
      </main>
    </BrandSurface>
  );
}
