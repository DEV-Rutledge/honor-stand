import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getDb } from "@/db";
import { isOwnerStripeSetupError } from "@/lib/stripe";
import { NotFound } from "@/services/products";
import { authenticate, RateLimited, type Stand } from "@/services/stands";

export const OWNER_COOKIE = "hs_owner";
export const BUYER_COOKIE = "hs_buyer";
const YEAR = 60 * 60 * 24 * 400;

export async function setOwnerCookie(standId: string, key: string) {
  (await cookies()).set(OWNER_COOKIE, `${standId}.${key}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !process.env.E2E,
    sameSite: "lax",
    path: "/",
    maxAge: YEAR,
  });
}

export async function clearOwnerCookie() {
  (await cookies()).delete(OWNER_COOKIE);
}

export async function buyerCookie(): Promise<string | null> {
  return (await cookies()).get(BUYER_COOKIE)?.value ?? null;
}

/** Set only after the buyer chooses to save a card. Stores a random value; the hash lives in the DB. */
export async function setBuyerCookie(value: string) {
  (await cookies()).set(BUYER_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !process.env.E2E,
    sameSite: "lax",
    path: "/",
    maxAge: YEAR,
  });
}

/** The signed-in owner's stand, or null. */
export async function currentStand(): Promise<Stand | null> {
  const cred = (await cookies()).get(OWNER_COOKIE)?.value;
  if (!cred) return null;
  return authenticate(await getDb(), cred);
}

/** For owner pages: the stand, or a redirect to sign in. */
export async function requireStand(): Promise<Stand> {
  const stand = await currentStand();
  if (!stand) redirect("/manage/signin");
  return stand;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Mutations must come from this site as JSON, so another site can't post a form at an owner's cookie. */
async function assertSameOrigin(req: Request) {
  const h = await headers();
  const origin = req.headers.get("origin");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!origin || !host || new URL(origin).host !== host)
    throw new HttpError(403, "Requests must come from this site");
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response | unknown>;

/**
 * Wraps a route handler: same-origin check for anything but GET, and errors mapped to plain-language
 * JSON ({ error }) with the right status. Returned plain values become JSON.
 */
export function route<C = unknown>(handler: Handler<C>) {
  return async (req: Request, ctx: C) => {
    try {
      if (req.method !== "GET") await assertSameOrigin(req);
      const out = await handler(req, ctx);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError)
        return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError)
        return NextResponse.json(
          { error: e.issues[0]?.message ?? "Check the form" },
          { status: 400 },
        );
      if (e instanceof NotFound)
        return NextResponse.json({ error: e.message || "Not found" }, { status: 404 });
      if (e instanceof RateLimited) return NextResponse.json({ error: e.message }, { status: 429 });
      if (isOwnerStripeSetupError(e))
        return NextResponse.json({ error: e.message }, { status: 503 });
      if (e instanceof SyntaxError)
        return NextResponse.json({ error: "That request wasn't valid JSON" }, { status: 400 });
      console.error(e);
      return NextResponse.json(
        { error: "Something went wrong on our side. Try again." },
        { status: 500 },
      );
    }
  };
}

/** For owner API routes. */
export async function ownerOr401(): Promise<Stand> {
  const stand = await currentStand();
  if (!stand) throw new HttpError(401, "Sign in to manage your stand");
  if (stand.isDemo) throw new HttpError(403, "This demo stand can't be edited");
  return stand;
}

export async function json(req: Request, maxChars = 100_000): Promise<unknown> {
  if (!req.headers.get("content-type")?.includes("application/json"))
    throw new HttpError(415, "Send JSON");
  const text = await req.text();
  if (text.length > maxChars) throw new HttpError(413, "That request is too big");
  return JSON.parse(text);
}

/** A stable per-network id for rate limits. Never stored in the clear. */
export async function clientId(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || h.get("x-real-ip") || "unknown";
}

/** "YYYY-MM-DD" today in a time zone. */
export function todayIn(timeZone: string, d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
}

/** This site's origin as the visitor reached it (used in printed QR codes). */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "honorstand.rutledgelogic.com";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
