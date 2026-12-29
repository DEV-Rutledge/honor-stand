import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Shop } from "@/components/client/shop";
import { getDb } from "@/db";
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
            <p className="text-sm text-muted-foreground">Add what you took, then check out.</p>
          </div>
        </div>
      </header>
      <div className="prism-rule" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-5">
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
      </main>
    </>
  );
}
