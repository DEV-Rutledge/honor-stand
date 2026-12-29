import type { Metadata } from "next";
import QRCode from "qrcode";
import { OwnerShell } from "@/components/chrome";
import { SetupFlow } from "@/components/client/setup-flow";
import { getDb } from "@/db";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import { requestOrigin, requireStand } from "@/lib/server";
import { listProducts } from "@/services/products";
import { markSetupStarted, setupProgress } from "@/services/setup";
import { refreshAccountStatus, stripeStatus } from "@/services/stand-stripe";
import { standBySlug } from "@/services/stands";

export const metadata: Metadata = { title: "Set up your stand · Honor Stand", robots: { index: false } };

const qr = (text: string) =>
  QRCode.toString(text, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#ffffff" },
  });

export default async function SetupPage({ searchParams }: PageProps<"/manage/setup">) {
  const stand = await requireStand();
  const db = await getDb();
  await markSetupStarted(db, stand);
  const q = await searchParams;
  const stripe =
    q.stripe === "return" ? await refreshAccountStatus(db, stand.id) : await stripeStatus(db, stand.id);
  const fresh = (await standBySlug(db, stand.slug))!;
  const progress = await setupProgress(db, fresh);
  const products = await listProducts(db, stand.id, true);
  const origin = await requestOrigin();
  const standUrl = `${origin}/s/${stand.slug}`;

  return (
    <OwnerShell standName={stand.name} slug={stand.slug} active="/manage/setup">
      <SetupFlow
        progress={progress}
        products={products}
        stripe={stripe}
        payments={stand.payments}
        cardToggle={PAY_DEFAULTS.cardToggleEnabled}
        stripeReturn={q.stripe === "return"}
        sign={stand.sign}
        standUrl={standUrl}
        qrSvg={await qr(standUrl)}
        slug={stand.slug}
        hasLogo={stand.hasLogo}
      />
    </OwnerShell>
  );
}
