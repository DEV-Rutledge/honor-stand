import type { CSSProperties, ReactNode } from "react";
import { BRAND_DEFAULTS, FARM } from "@/lib/brand-defaults";
import { ownerAccentColor } from "@/lib/branding";
import { currentStand } from "@/lib/server";

export default async function ManageLayout({ children }: { children: ReactNode }) {
  if (BRAND_DEFAULTS.ownerAppKeepsCurrentLook) return children;

  const stand = await currentStand();
  const accent = stand
    ? ownerAccentColor(stand.branding, stand.sign, stand.hasSignPhoto)
    : FARM.tomato;

  return (
    <div
      className="owner-farm flex min-h-dvh flex-1 flex-col"
      data-owner-theme="farm"
      style={{ ["--owner-accent" as string]: accent } as CSSProperties}
    >
      {children}
    </div>
  );
}
