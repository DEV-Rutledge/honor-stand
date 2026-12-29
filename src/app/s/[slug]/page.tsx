import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandSurface, BuyerHeader, PaymentTrust, PoweredBy } from "@/components/brand-frame";
import { Shop } from "@/components/client/shop";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import { isSoldOut, listProducts } from "@/services/products";
import { cardReady, getStandStripe } from "@/services/stand-stripe";
import { standBySlug } from "@/services/stands";

export const dynamic = "force-dynamic"; // prices are always today's

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const stand = await standBySlug(await getDb(), (await params).slug);
  return {
    title: stand ? `${stand.name} · Honor Stand` : "Stand not found",
    robots: { index: false },
  };
}

export default async function StandPage({ params }: PageProps<"/s/[slug]">) {
  const db = await getDb();
  const stand = await standBySlug(db, (await params).slug);
  if (!stand) notFound();
  const products = await listProducts(db, stand.id);
  const cards = cardReady(await getStandStripe(db, stand.id));
  const items = products.map((p) => ({
    id: p.id,
    name: p.name,
    priceCents: p.priceCents,
    note: p.note,
    soldOut: isSoldOut(p),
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
        <div className="mb-4">
          <PaymentTrust brand={brand} />
        </div>
        {items.length === 0 ? (
          <p>Nothing is listed right now.</p>
        ) : (
          <Shop
            slug={stand.slug}
            items={items}
            cardReady={cards}
            saveCardEnabled={PAY_DEFAULTS.saveCardEnabled}
          />
        )}
        <PoweredBy brand={brand} />
      </main>
    </BrandSurface>
  );
}
