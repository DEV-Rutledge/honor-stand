import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "hs_admin";
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
const MIN_KEY_LENGTH = 32;

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The configured admin key, or null when missing or shorter than 32 characters. */
export function adminKey(): string | null {
  const key = process.env.HONOR_STAND_ADMIN_KEY;
  if (!key || key.length < MIN_KEY_LENGTH) return null;
  return key;
}

export function adminConfigured(): boolean {
  return adminKey() !== null;
}

/** Compare SHA-256 hashes in constant time. Never compares the raw keys. */
export function adminKeyMatches(submitted: string): boolean {
  const key = adminKey();
  if (!key) return false;
  return safeEqual(sha256(submitted), sha256(key));
}

function signExpiry(expiresAt: string, key: string): string {
  return createHmac("sha256", key).update(`hs-admin-v1|${expiresAt}`).digest("base64url");
}

export function mintAdminCookie(now = Date.now()): string {
  const key = adminKey();
  if (!key) throw new Error("Admin is not configured");
  const expiresAt = String(now + ADMIN_SESSION_MS);
  return `${expiresAt}.${signExpiry(expiresAt, key)}`;
}

export function adminCookieValid(value: string | undefined, now = Date.now()): boolean {
  const key = adminKey();
  if (!key || !value) return false;
  const dot = value.indexOf(".");
  if (dot < 1) return false;
  const expiresAt = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  if (!/^\d{10,16}$/.test(expiresAt) || !mac) return false;
  if (Number(expiresAt) <= now) return false;
  const expected = signExpiry(expiresAt, key);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return safeEqual(a, b);
}

export async function setAdminCookie() {
  (await cookies()).set(ADMIN_COOKIE, mintAdminCookie(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !process.env.E2E,
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_MS / 1000,
  });
}

export async function clearAdminCookie() {
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function currentAdmin(): Promise<boolean> {
  if (!adminConfigured()) return false;
  return adminCookieValid((await cookies()).get(ADMIN_COOKIE)?.value);
}
