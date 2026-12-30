import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { KitDesigner } from "@/components/client/kit-designer";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { DEMO_ALIAS_SLUG, DEMO_BANNER, DEMO_SLUG } from "@/lib/demo";
import { KIT_QR_OPTIONS, kitItemUrl, kitSectionUrl, kitStandUrl } from "@/lib/kit";
import { requestOrigin } from "@/lib/server";
import { groupStandSections, shouldSkipSections } from "@/lib/stand-sections";
import { isSoldOut, listProducts } from "@/services/products";
import { standBySlug } from "@/services/stands";

export const dynamic = "force-dynamic";

const kitQr = (text: string) => QRCode.toString(text, KIT_QR_OPTIONS);

export async function generateMetadata({
  params,
}: PageProps<"/s/[slug]/kit">): Promise<Metadata> {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG || slug === DEMO_SLUG) {
    return { title: "Demo sign & QR kit · Sunny Acres Farm Stand", robots: { index: false } };
  }
  return { title: "Stand not found", robots: { index: false } };
}

export default async function DemoKitPage({ params }: PageProps<"/s/[slug]/kit">) {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) redirect(`/s/${DEMO_SLUG}/kit`);
  const db = await getDb();
  const stand = await standBySlug(db, slug);
  if (!stand || !stand.isDemo) notFound();

  const origin = await requestOrigin();
  const products = await listProducts(db, stand.id);
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });
  const buyerUrl = kitStandUrl(origin, stand.slug, "buyer");
  const todayUrl = kitStandUrl(origin, stand.slug, "today");
  const kitProducts = await Promise.all(
    products.map(async (p) => {
      const url = kitItemUrl(origin, stand.slug, p.id);
      return {
        id: p.id,
        name: p.name,
        priceCents: p.priceCents,
        note: p.note,
        soldOut: isSoldOut(p),
        category: p.category,
        categoryLabel: p.categoryLabel,
        url,
        svg: await kitQr(url),
      };
    }),
  );
  const sectionQrs = !shouldSkipSections(kitProducts)
    ? await Promise.all(
        groupStandSections(kitProducts).map(async (section) => {
          const url = kitSectionUrl(origin, stand.slug, section.key);
          return { key: section.key, url, svg: await kitQr(url) };
        }),
      )
    : [];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-6">
      <p
        role="status"
        className="mb-4 rounded-lg border-2 px-4 py-3 text-base font-medium print:hidden"
        style={{ borderColor: brand.applied ? brand.accentStripe : "var(--primary)" }}
      >
        {DEMO_BANNER}
      </p>
      <h1 className="mb-4 text-2xl font-semibold print:hidden">Sign & QR kit</h1>
      <KitDesigner
        slug={stand.slug}
        standName={stand.name}
        buyerUrl={buyerUrl}
        todayUrl={todayUrl}
        buyerQr={await kitQr(buyerUrl)}
        todayQr={await kitQr(todayUrl)}
        initial={stand.sign}
        hasLogo={stand.hasLogo}
        hasPhoto={stand.hasSignPhoto}
        photoVersion={stand.signPhotoUpdatedAt}
        payments={stand.payments}
        brandBg={brand.signBg}
        brandFg={brand.signFg}
        brandingSaved={brand.applied}
        products={kitProducts}
        sectionQrs={sectionQrs}
        cardReady={false}
        readOnly
      />
    </main>
  );
}
