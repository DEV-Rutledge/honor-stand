import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Shop } from "@/components/client/shop";
import { getDb } from "@/db";
import { DEMO_ALIAS_SLUG, DEMO_BANNER, DEMO_SLUG } from "@/lib/demo";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import {
  enabledMethods,
  METHOD_LABEL,
  NEEDS_MANUAL_NOTE,
} from "@/lib/payments";
import { cleanupDemoInvoices } from "@/services/demo";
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
  const items = products.map((p) => ({
    id: p.id,
    name: p.name,
    priceCents: p.priceCents,
    note: p.note,
    soldOut: isSoldOut(p),
  }));
  const methods = enabledMethods(stand.payments).map((m) => ({
    method: m,
    label: METHOD_LABEL[m],
    manualNote: NEEDS_MANUAL_NOTE[m],
  }));

  return (
    <>
      <header className="band-dark px-5 py-5">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          {stand.hasLogo && (
            // eslint-disable-next-line @next/next/no-img-element -- owner logo served from this site
            <img
              src={`/api/logo/${stand.slug}`}
              alt=""
              className="size-12 rounded-md bg-white object-contain"
            />
          )}
          <div>
            <h1 className="text-2xl font-semibold">{stand.name}</h1>
            <p className="text-base text-muted-foreground">Add what you took, then check out.</p>
          </div>
        </div>
      </header>
      <div className="prism-rule" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-5">
        {stand.isDemo && (
          <p
            role="status"
            className="mb-4 rounded-lg border-2 border-primary bg-lavender px-4 py-3 text-base font-medium"
          >
            {DEMO_BANNER}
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
      </main>
    </>
  );
}
