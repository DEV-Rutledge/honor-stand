import type { Metadata } from "next";
import QRCode from "qrcode";
import { OwnerShell } from "@/components/chrome";
import { KitDesigner } from "@/components/client/kit-designer";
import { LabelDesigner } from "@/components/client/label-designer";
import { SignDesigner } from "@/components/client/sign-designer";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { KIT_QR_OPTIONS, LABEL_QR_OPTIONS, kitItemUrl, kitSectionUrl, kitStandUrl } from "@/lib/kit";
import { preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requestOrigin, requireStand } from "@/lib/server";
import { groupStandSections, shouldSkipSections } from "@/lib/stand-sections";
import { isSoldOut, listProducts } from "@/services/products";
import { cardReady, getStandStripe } from "@/services/stand-stripe";

export const metadata: Metadata = { title: "Print · Honor Stand", robots: { index: false } };

/** QR codes are always black on white with a quiet zone, so they scan in sun and shade. */
const qr = (text: string) => QRCode.toString(text, LABEL_QR_OPTIONS);
const kitQr = (text: string) => QRCode.toString(text, KIT_QR_OPTIONS);

export default async function PrintPage({ searchParams }: PageProps<"/manage/print">) {
  const stand = await requireStand();
  const tabParam = (await searchParams).tab;
  const tab = tabParam === "sign" ? "sign" : tabParam === "kit" ? "kit" : "labels";
  const origin = await requestOrigin();
  const db = await getDb();
  const products = await listProducts(db, stand.id);
  const standUrl = `${origin}/s/${stand.slug}`;
  const items = await Promise.all(
    products.map(async (p) => ({
      id: p.id,
      name: p.name,
      priceCents: p.priceCents,
      url: `${standUrl}?i=${p.id}`,
      svg: await qr(`${standUrl}?i=${p.id}`),
    })),
  );
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });

  const tabLink = (id: "labels" | "sign" | "kit", text: string) => (
    <a
      href={`/manage/print?tab=${id}`}
      aria-current={tab === id ? "page" : undefined}
      className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${tab === id ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
    >
      {text}
    </a>
  );

  const kitProducts =
    tab === "kit"
      ? await Promise.all(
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
        )
      : [];
  const sectionQrs =
    tab === "kit" && !shouldSkipSections(kitProducts)
      ? await Promise.all(
          groupStandSections(kitProducts).map(async (section) => {
            const url = kitSectionUrl(origin, stand.slug, section.key);
            return { key: section.key, url, svg: await kitQr(url) };
          }),
        )
      : [];
  const buyerUrl = kitStandUrl(origin, stand.slug, "buyer");
  const todayUrl = kitStandUrl(origin, stand.slug, "today");

  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage/print"
      showPreorders={preordersOwnerTabVisible()}
    >
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        {tabLink("labels", "Product labels")}
        {tabLink("sign", "Stand sign")}
        {tabLink("kit", "Sign & QR kit")}
      </div>
      {tab === "labels" ? (
        <LabelDesigner items={items} standName={stand.name} />
      ) : tab === "kit" ? (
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
          cardReady={cardReady(await getStandStripe(db, stand.id))}
        />
      ) : (
        <SignDesigner
          slug={stand.slug}
          standUrl={standUrl}
          qrSvg={await qr(standUrl)}
          initial={stand.sign}
          hasLogo={stand.hasLogo}
          hasPhoto={stand.hasSignPhoto}
          photoVersion={stand.signPhotoUpdatedAt}
          payments={stand.payments}
          brandBg={brand.signBg}
          brandFg={brand.signFg}
          brandingSaved={brand.applied}
        />
      )}
    </OwnerShell>
  );
}
