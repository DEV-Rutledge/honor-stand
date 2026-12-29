import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { LIVE_CACHE } from "@/lib/live";
import { livePublicBySlug, publicLiveJson } from "@/services/live";

type Ctx = { params: Promise<{ slug: string }> };

const cacheHeaders = { "Cache-Control": LIVE_CACHE };

/** Public live list. No buyer, invoice, sales or payment fields. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const live = await livePublicBySlug(await getDb(), (await ctx.params).slug);
    if (!live) {
      return NextResponse.json({ error: "Stand not found" }, { status: 404, headers: cacheHeaders });
    }
    return NextResponse.json(publicLiveJson(live), { headers: cacheHeaders });
  } catch {
    return NextResponse.json(
      { error: "We couldn't load the stand right now. Try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
