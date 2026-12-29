import type { Metadata } from "next";
import { OwnerShell } from "@/components/chrome";
import { BrandingEditor } from "@/components/client/branding-editor";
import { preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requireStand } from "@/lib/server";

export const metadata: Metadata = { title: "Branding · Honor Stand", robots: { index: false } };

export default async function BrandingPage() {
  const stand = await requireStand();
  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage/branding"
      showPreorders={preordersOwnerTabVisible()}
    >
      <h1 className="mb-1 text-2xl font-semibold">Make this stand yours</h1>
      <p className="mb-4 text-muted-foreground">
        Logo, colors, name and tagline show on the buyer page, receipt and printed sign after you
        tap Save branding. You can skip this and come back any time.
      </p>
      <BrandingEditor
        slug={stand.slug}
        name={stand.name}
        sign={stand.sign}
        branding={stand.branding}
        hasLogo={stand.hasLogo}
        hasSignPhoto={stand.hasSignPhoto}
        photoVersion={stand.signPhotoUpdatedAt}
      />
    </OwnerShell>
  );
}
