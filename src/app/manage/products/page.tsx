import type { Metadata } from "next";
import { OwnerShell } from "@/components/chrome";
import { ProductList } from "@/components/client/product-editor";
import { getDb } from "@/db";
import { preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requireStand } from "@/lib/server";
import { listProducts } from "@/services/products";

export const metadata: Metadata = { title: "Products · Honor Stand", robots: { index: false } };

export default async function ProductsPage() {
  const stand = await requireStand();
  const products = await listProducts(await getDb(), stand.id, true);
  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage/products"
      showPreorders={preordersOwnerTabVisible()}
    >
      <h1 className="mb-1 text-2xl font-semibold">Products</h1>
      <p className="mb-4 text-muted-foreground">
        Price changes are live for buyers right away. Printed labels never need to change.
      </p>
      <ProductList products={products} />
    </OwnerShell>
  );
}
