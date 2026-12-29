import { ImageResponse } from "next/og";
import { getDb } from "@/db";
import { POWERED_BY } from "@/lib/brand-defaults";
import { resolveBrand } from "@/lib/branding";
import { DEMO_ALIAS_SLUG, DEMO_SLUG } from "@/lib/demo";
import { inStockItems, LIVE_IMAGE_CACHE, updatedAgo } from "@/lib/live";
import { formatCents } from "@/lib/money";
import { livePublicBySlug } from "@/services/live";
import { getLogo } from "@/services/stands";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "At the stand today";

function dataUrl(bytes: Uint8Array, type: string): string {
  return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

async function logoForCard(slug: string): Promise<string | null> {
  const logo = await getLogo(await getDb(), slug);
  if (!logo) return null;
  if (logo.type === "image/png" || logo.type === "image/jpeg" || logo.type === "image/webp") {
    return dataUrl(logo.bytes, logo.type);
  }
  return null;
}

function Card({
  standName,
  logo,
  closed,
  status,
  items,
  changedAt,
  bg,
  headerBg,
  headerFg,
  body,
  muted,
  accent,
}: {
  standName: string;
  logo: string | null;
  closed: boolean;
  status: string | null;
  items: { id: string; name: string; priceCents: number; label: string }[];
  changedAt: string;
  bg: string;
  headerBg: string;
  headerFg: string;
  body: string;
  muted: string;
  accent: string;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: bg,
        color: body,
        fontSize: 32,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          background: headerBg,
          color: headerFg,
          padding: "28px 40px",
        }}
      >
        {logo && (
          // ImageResponse renders img tags; next/image is not used here.
          <img
            src={logo}
            width={72}
            height={72}
            alt=""
            style={{ borderRadius: 8, background: "#fff" }}
          />
        )}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 28 }}>{standName}</div>
          <div style={{ fontSize: 48, fontWeight: 700 }}>At the stand today</div>
        </div>
      </div>
      <div style={{ height: 10, background: accent }} />
      {closed && (
        <div
          style={{
            display: "flex",
            background: headerBg,
            color: headerFg,
            padding: "12px 40px",
            fontSize: 32,
            fontWeight: 700,
          }}
        >
          Closed right now
        </div>
      )}
      <div
        style={{ display: "flex", flexDirection: "column", padding: "28px 40px", gap: 14, flex: 1 }}
      >
        {status ? (
          <div style={{ fontSize: 40, fontWeight: 700 }}>{status}</div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              style={{ display: "flex", justifyContent: "space-between", fontSize: 34 }}
            >
              <span>{item.name}</span>
              <span>
                {formatCents(item.priceCents)}
                {closed ? "" : ` · ${item.label}`}
              </span>
            </div>
          ))
        )}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "16px 40px 28px",
          color: muted,
          fontSize: 28,
        }}
      >
        <span>{updatedAgo(changedAt)}</span>
        <span>{POWERED_BY}</span>
      </div>
    </div>
  );
}

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  let slug = (await params).slug;
  if (slug === DEMO_ALIAS_SLUG) slug = DEMO_SLUG;
  const live = await livePublicBySlug(await getDb(), slug);
  if (!live) {
    return new ImageResponse(
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f4f2f7",
          fontSize: 40,
        }}
      >
        Stand not found
      </div>,
      size,
    );
  }
  const brand = resolveBrand({
    branding: live.stand.branding,
    sign: live.stand.sign,
    hasPhoto: live.stand.hasSignPhoto,
  });
  const open = inStockItems(live.items).slice(0, 4);
  const status = live.closed
    ? null
    : live.items.length === 0
      ? "Nothing listed right now"
      : open.length === 0
        ? "Sold out for today"
        : null;
  const props = {
    standName: live.stand.name,
    closed: live.closed,
    status,
    items: live.closed ? [] : open,
    changedAt: live.changedAt,
    bg: brand.applied ? brand.surface : "#f4f2f7",
    headerBg: brand.applied ? brand.headerBg : "#232326",
    headerFg: brand.applied ? brand.headerFg : "#ffffff",
    body: brand.applied ? brand.body : "#232326",
    muted: brand.applied ? brand.muted : "#5c5a63",
    accent: brand.applied ? brand.accentStripe : "#9b7be0",
  };
  const headers = { "Cache-Control": LIVE_IMAGE_CACHE, "X-Content-Type-Options": "nosniff" };
  let logo: string | null = null;
  try {
    logo = await logoForCard(live.stand.slug);
    return new ImageResponse(<Card {...props} logo={logo} />, { ...size, headers });
  } catch {
    return new ImageResponse(<Card {...props} logo={null} />, { ...size, headers });
  }
}
