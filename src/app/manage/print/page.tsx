import type { Metadata } from "next";
import QRCode from "qrcode";
import { OwnerShell } from "@/components/chrome";
import { LabelDesigner } from "@/components/client/label-designer";
import { SignDesigner } from "@/components/client/sign-designer";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requestOrigin, requireStand } from "@/lib/server";
import { listProducts } from "@/services/products";

export const metadata: Metadata = { title: "Print · Honor Stand", robots: { index: false } };

/** QR codes are always black on white with a quiet zone, so they scan in sun and shade. */
const qr = (text: string) =>
  QRCode.toString(text, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#ffffff" },
  });

export default async function PrintPage({ searchParams }: PageProps<"/manage/print">) {
  const stand = await requireStand();
  const tab = (await searchParams).tab === "sign" ? "sign" : "labels";
  const origin = await requestOrigin();
  const products = await listProducts(await getDb(), stand.id);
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

  const tabLink = (id: "labels" | "sign", text: string) => (
    <a
      href={`/manage/print?tab=${id}`}
      aria-current={tab === id ? "page" : undefined}
      className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${tab === id ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
    >
      {text}
    </a>
  );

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
      </div>
      {tab === "labels" ? (
        <LabelDesigner items={items} standName={stand.name} />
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
