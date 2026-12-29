import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandSurface, BuyerHeader, PaymentTrust, PoweredBy } from "@/components/brand-frame";
import { PreorderShop } from "@/components/client/preorder-shop";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { preordersLiveForStand } from "@/lib/preorder-flag";
import { publicCatalog } from "@/services/preorders";
import { standBySlug } from "@/services/stands";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps<"/s/[slug]/preorder">): Promise<Metadata> {
  const stand = await standBySlug(await getDb(), (await params).slug);
  return { title: stand ? `Preorder · ${stand.name}` : "Stand not found", robots: { index: false } };
}

export default async function PreorderPage({ params }: PageProps<"/s/[slug]/preorder">) {
  const db = await getDb();
  const stand = await standBySlug(db, (await params).slug);
  if (!stand || !preordersLiveForStand(stand)) notFound();
  const items = await publicCatalog(db, stand);
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });
  return (
    <BrandSurface brand={brand}>
      <BuyerHeader
        brand={brand}
        name={stand.name}
        tagline="Reserve ahead, then pick up."
        logoSrc={stand.hasLogo ? `/api/logo/${stand.slug}` : null}
      />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-5">
        <PaymentTrust brand={brand} />
        <h2 className="mt-4 mb-3 text-xl font-semibold">Preorder</h2>
        {items.length === 0 ? (
          <p>Nothing is open for preorder right now.</p>
        ) : (
          <PreorderShop
            slug={stand.slug}
            cancelNote={stand.preorderCancelNote}
            timeZone={stand.timeZone}
            items={items.map((it) => ({
              id: it.id,
              name: it.name,
              note: it.note,
              priceType: it.priceType,
              priceCents: it.priceCents,
              left: it.left,
              perOrderLimit: it.perOrderLimit,
              cutoffAt: it.cutoffAt?.toISOString() ?? null,
              windows: it.windows.map((w) => ({
                id: w.id,
                startsAt: w.startsAt.toISOString(),
                endsAt: w.endsAt.toISOString(),
                place: w.place,
                placesLeft: w.placesLeft,
                full: w.full,
                pastCutoff: w.pastCutoff,
              })),
            }))}
          />
        )}
        <PoweredBy brand={brand} />
      </main>
    </BrandSurface>
  );
}
