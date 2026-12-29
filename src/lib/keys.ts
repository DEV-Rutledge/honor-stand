import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const b64url = (b: Buffer) => b.toString("base64url");

export const newId = () => crypto.randomUUID();
/** Owner key: 32 random bytes. Only its SHA-256 is stored. */
export const newOwnerKey = () => b64url(randomBytes(32));
/** Private invoice link token: 24 random bytes. */
export const newInvoiceToken = () => b64url(randomBytes(24));
/** Private preorder link token: same shape as invoice tokens. */
export const newPreorderToken = () => b64url(randomBytes(24));

const PICKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** Short pickup code, unique per stand. No look-alike 0/O/1/I. */
export function newPickupCode(): string {
  const bytes = randomBytes(6);
  return Array.from(bytes, (n) => PICKUP_ALPHABET[n % PICKUP_ALPHABET.length]).join("");
}
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export function keyMatches(key: string, storedHash: string): boolean {
  const a = Buffer.from(hashKey(key), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function slugFor(name: string): string {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30)
      .replace(/-$/, "") || "stand";
  const bytes = randomBytes(5);
  const suffix = Array.from(bytes, (n) => ALPHABET[n % ALPHABET.length]).join("");
  return `${base}-${suffix}`;
}
