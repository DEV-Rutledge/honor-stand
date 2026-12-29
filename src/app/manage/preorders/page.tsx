import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OwnerShell } from "@/components/chrome";
import { PreorderOwner } from "@/components/client/preorder-owner";
import { getDb } from "@/db";
import {
  PREORDERS_COMING_SOON,
  preordersGloballyEnabled,
  preordersOwnerTabVisible,
} from "@/lib/preorder-flag";
import { requireStand } from "@/lib/server";
import { itemWindowIds, listItems, listOrders, listWindows } from "@/services/preorders";
import { listProducts } from "@/services/products";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Preorders · Honor Stand", robots: { index: false } };

export default async function PreordersPage() {
  if (!preordersGloballyEnabled()) notFound();
  const stand = await requireStand();
  const db = await getDb();
  if (!stand.preordersEnabled) {
    return (
      <OwnerShell
        standName={stand.name}
        slug={stand.slug}
        active="/manage/preorders"
        showPreorders={preordersOwnerTabVisible()}
      >
        <h1 className="mb-2 text-2xl font-semibold">Preorders</h1>
        <p>{PREORDERS_COMING_SOON}</p>
      </OwnerShell>
    );
  }
  const [items, windows, orders, products] = await Promise.all([
    listItems(db, stand.id),
    listWindows(db, stand.id),
    listOrders(db, stand.id),
    listProducts(db, stand.id, true),
  ]);
  const withWindows = await Promise.all(
    items.map(async (it) => ({
      id: it.id,
      name: it.name,
      note: it.note,
      category: it.category,
      priceType: it.priceType,
      priceCents: it.priceCents,
      finalPriceCents: it.finalPriceCents,
      pricePerLbCents: it.pricePerLbCents,
      qtyOffered: it.qtyOffered,
      perOrderLimit: it.perOrderLimit,
      open: it.open,
      windowIds: await itemWindowIds(db, stand.id, it.id),
    })),
  );
  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage/preorders"
      showPreorders={preordersOwnerTabVisible()}
    >
      <h1 className="mb-1 text-2xl font-semibold">Preorders</h1>
      <p className="mb-4 text-muted-foreground">
        Buyers reserve ahead and pay on your Stripe account. Honor Stand never holds the money.
      </p>
      <PreorderOwner
        timeZone={stand.timeZone}
        cancelNote={stand.preorderCancelNote}
        items={withWindows}
        windows={windows.map((w) => ({
          id: w.id,
          startsAt: w.startsAt.toISOString(),
          endsAt: w.endsAt.toISOString(),
          place: w.place,
          capacity: w.capacity,
          cancelledAt: w.cancelledAt?.toISOString() ?? null,
        }))}
        orders={orders.map((o) => ({
          id: o.id,
          number: o.number,
          pickupCode: o.pickupCode,
          windowId: o.windowId,
          buyerName: o.buyerName,
          buyerNote: o.buyerNote,
          status: o.status,
          paidCents: o.paidCents,
          deposit: o.deposit,
          balanceCents: o.balanceCents,
          balanceStatus: o.balanceStatus,
          cancelRequestedAt: o.cancelRequestedAt?.toISOString() ?? null,
          lines: o.lines.map((l) => ({ name: l.name, qty: l.qty })),
        }))}
        products={products.map((p) => ({ id: p.id, name: p.name }))}
      />
    </OwnerShell>
  );
}
