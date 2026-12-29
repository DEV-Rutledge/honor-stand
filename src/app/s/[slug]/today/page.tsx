import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BrandSurface, BuyerHeader, PoweredBy } from "@/components/brand-frame";
import { LiveBoard } from "@/components/client/live-board";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { DEMO_ALIAS_SLUG, DEMO_BANNER, DEMO_SLUG } from "@/lib/demo";
import { livePath, ogAlt, ogDescription, ogImagePath, ogTitle } from "@/lib/live";
import { requestOrigin } from "@/lib/server";
import { livePublicBySlug, publicLiveJson } from "@/services/live";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps<"/s/[slug]/today">): Promise<Metadata> {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) {
    return { title: "At the stand today · Sunny Acres Farm Stand", robots: { index: false } };
  }
  try {
    const live = await livePublicBySlug(await getDb(), slug);
    if (!live) return { title: "Stand not found", robots: { index: false } };
    const origin = await requestOrigin();
    const title = ogTitle(live.stand.name);
    const description = ogDescription({
      closed: live.closed,
      items: live.items,
      changedAt: live.changedAt,
    });
    const url = `${origin}${livePath(live.stand.slug)}`;
    const image = `${origin}${ogImagePath(live.stand.slug, live.version)}`;
    return {
      title,
      description,
      robots: { index: false },
      alternates: { canonical: url },
      openGraph: {
        title,
        description,
        url,
        type: "website",
        images: [
          { url: image, width: 1200, height: 630, alt: ogAlt(live.stand.name, live.closed) },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [image],
      },
    };
  } catch {
    return { title: "At the stand today", robots: { index: false } };
  }
}

export default async function LiveTodayPage({ params }: PageProps<"/s/[slug]/today">) {
  const slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) redirect(`/s/${DEMO_SLUG}/today`);

  let live;
  try {
    live = await livePublicBySlug(await getDb(), slug);
  } catch {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <p>We couldn&apos;t load the stand right now. Try again.</p>
      </main>
    );
  }
  if (!live) notFound();

  const stand = live.stand;
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });
  const logoSrc = stand.hasLogo ? `/api/logo/${stand.slug}` : null;
  const origin = await requestOrigin();
  const tagline = brand.applied ? brand.buyerTagline : stand.sign.tagline || undefined;

  return (
    <BrandSurface brand={brand}>
      <BuyerHeader
        brand={brand}
        name={stand.name}
        kicker="At the stand today"
        tagline={tagline}
        logoSrc={logoSrc}
        titleTestId="live-stand-name"
      />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-5">
        <LiveBoard
          slug={stand.slug}
          standName={stand.name}
          initial={publicLiveJson(live)}
          demoBanner={stand.isDemo ? DEMO_BANNER : null}
          payHref={`/s/${stand.slug}`}
          origin={origin}
        />
        <PoweredBy brand={brand} />
      </main>
    </BrandSurface>
  );
}
