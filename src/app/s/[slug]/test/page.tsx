import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BrandSurface, BuyerHeader, PaymentTrust, PoweredBy } from "@/components/brand-frame";
import { Shop } from "@/components/client/shop";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { DEMO_ALIAS_SLUG, DEMO_SLUG } from "@/lib/demo";
import { enabledMethods, METHOD_LABEL, NEEDS_MANUAL_NOTE } from "@/lib/payments";
import { currentStand } from "@/lib/server";
import { parseSectionParam, shouldSkipSections } from "@/lib/stand-sections";
import { TEST_SALE_BANNER, testSalePath } from "@/lib/test-sale";
import { photoMetaForStand } from "@/services/product-photos";
import { isSoldOut, listProducts } from "@/services/products";
import { cardReady, getStandStripe } from "@/services/stand-stripe";
import { standBySlug } from "@/services/stands";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Test sale · Honor Stand", robots: { index: false } };
}

export default async function TestSalePage({
  params,
  searchParams,
}: PageProps<"/s/[slug]/test">) {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) redirect(`/s/${DEMO_SLUG}`);
  const db = await getDb();
  const stand = await standBySlug(db, slug);
  if (!stand || stand.isDemo) notFound();
  const owner = await currentStand();
  if (!owner || owner.id !== stand.id) redirect("/manage/signin");

  const [products, photos] = await Promise.all([
    listProducts(db, stand.id),
    photoMetaForStand(db, stand.id),
  ]);
  const cards = cardReady(await getStandStripe(db, stand.id));
  const items = products.map((p) => ({
    id: p.id,
    name: p.name,
    priceCents: p.priceCents,
    note: p.note,
    soldOut: isSoldOut(p),
    category: p.category,
    categoryLabel: p.categoryLabel,
    photoVersion: photos.get(p.id) ?? null,
  }));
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
  const q = await searchParams;
  const initialSection = parseSectionParam(q.section);
  const grouped = items.length > 0 && !shouldSkipSections(items);
  const path = testSalePath(stand.slug);

  return (
    <BrandSurface brand={brand}>
      <div className="flex h-dvh flex-col overflow-hidden">
        <BuyerHeader
          brand={brand}
          name={stand.name}
          tagline="Test sale, no charge"
          logoSrc={logoSrc}
        />
        <main
          className={`mx-auto flex w-full min-h-0 flex-1 flex-col px-4 py-5 md:px-5 ${grouped ? "max-w-[1040px]" : "max-w-3xl"}`}
        >
          <p
            role="status"
            className="mb-4 rounded-lg border-2 px-4 py-3 text-base font-medium"
            style={{ borderColor: brand.applied ? brand.accentStripe : "var(--primary)" }}
          >
            {TEST_SALE_BANNER}
          </p>
          <div className="mb-4">
            <PaymentTrust brand={brand} />
          </div>
          {items.length === 0 ? (
            <p className="text-lg">Add something you sell, then try a test sale.</p>
          ) : (
            <Shop
              slug={stand.slug}
              items={items}
              cardReady={cards}
              payments={stand.payments}
              methods={methods}
              testSale
              shopPath={path}
              initialSection={initialSection}
              footer={
                <>
                  <p className="mt-4">
                    <Link
                      href="/manage"
                      className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
                    >
                      Leave test sale
                    </Link>
                  </p>
                  <PoweredBy brand={brand} />
                </>
              }
            />
          )}
          {items.length === 0 && (
            <>
              <p className="mt-4">
                <Link
                  href="/manage"
                  className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
                >
                  Leave test sale
                </Link>
              </p>
              <PoweredBy brand={brand} />
            </>
          )}
        </main>
      </div>
    </BrandSurface>
  );
}
