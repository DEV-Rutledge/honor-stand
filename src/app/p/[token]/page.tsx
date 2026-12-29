import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { BrandSurface, BuyerHeader, PoweredBy } from "@/components/brand-frame";
import { ConfirmingPayment } from "@/components/client/confirming";
import { PreorderOrderActions } from "@/components/client/preorder-order";
import { getDb } from "@/db";
import { resolveBrand } from "@/lib/branding";
import { formatCents } from "@/lib/money";
import { formatWindow } from "@/lib/preorder-time";
import { requestOrigin } from "@/lib/server";
import { confirmPreorderFromReturn } from "@/services/preorder-checkout";
import { listWindows, orderByToken } from "@/services/preorders";
import { standById } from "@/services/stands";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your preorder · Honor Stand", robots: { index: false } };

export default async function PreorderOrderPage({
  params,
  searchParams,
}: PageProps<"/p/[token]">) {
  const db = await getDb();
  const token = (await params).token;
  const q = await searchParams;
  if (q.paid === "1") {
    await confirmPreorderFromReturn(db, token, typeof q.session_id === "string" ? q.session_id : null);
  }
  const found = await orderByToken(db, token);
  if (!found) notFound();
  const stand = await standById(db, found.standId);
  if (!stand) notFound();
  const order = (await orderByToken(db, token))!.order;
  const windows = await listWindows(db, stand.id);
  const window = windows.find((w) => w.id === order.windowId);
  const shown = window
    ? formatWindow(window.startsAt, window.endsAt, stand.timeZone)
    : null;
  const brand = resolveBrand({
    branding: stand.branding,
    sign: stand.sign,
    hasPhoto: stand.hasSignPhoto,
  });
  const origin = await requestOrigin();
  const pickupUrl = `${origin}/p/${order.token}`;
  const qr = await QRCode.toString(pickupUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const confirming = q.paid === "1" && order.status === "held";
  const reserved = ["reserved", "picked_up", "paid_after_release", "no_show"].includes(order.status);

  return (
    <BrandSurface brand={brand}>
      <BuyerHeader
        brand={brand}
        name={stand.name}
        kicker="Preorder"
        logoSrc={stand.hasLogo ? `/api/logo/${stand.slug}` : null}
      />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-5 py-5">
        {confirming && <ConfirmingPayment />}
        {order.status === "expired" && (
          <p className="text-lg">Your hold ran out. You can try again if some are left.</p>
        )}
        {reserved && (
          <section className="rounded-lg border-2 bg-card p-4" data-testid="preorder-confirm">
            <p className="text-2xl font-semibold">You&apos;re reserved</p>
            {order.lines.map((l) => (
              <p key={l.itemId} className="mt-2 text-lg">
                {l.qty} × {l.name}
              </p>
            ))}
            {shown && window && (
              <p className="mt-2">
                Pickup {shown.day} {shown.range} · {window.place}
              </p>
            )}
            <p className="mt-2">Paid {formatCents(order.paidCents)}</p>
            {order.deposit && order.balanceStatus === "not_due" && (
              <p>Deposit paid, balance later.</p>
            )}
            {order.balanceStatus === "due" && (
              <p>Balance due {formatCents(order.balanceCents ?? 0)}</p>
            )}
            {stand.preorderCancelNote && (
              <p className="mt-2 text-sm text-muted-foreground">{stand.preorderCancelNote}</p>
            )}
            <p className="mt-4 text-sm text-muted-foreground">Pickup code</p>
            <p className="text-4xl font-semibold tracking-widest" data-testid="pickup-code">
              {order.pickupCode}
            </p>
            <div
              className="mt-3 w-40"
              aria-label="Pickup QR code"
              dangerouslySetInnerHTML={{ __html: qr }}
            />
          </section>
        )}
        {q.canceled === "1" && order.status === "held" && (
          <p>Checkout was cancelled. Your hold is still open for a little while.</p>
        )}
        <PreorderOrderActions
          token={order.token}
          status={order.status}
          balanceDue={order.balanceStatus === "due"}
        />
        <Link className="inline-flex min-h-11 items-center text-primary underline" href={`/s/${stand.slug}`}>
          Back to the stand
        </Link>
        <PoweredBy brand={brand} />
      </main>
    </BrandSurface>
  );
}
