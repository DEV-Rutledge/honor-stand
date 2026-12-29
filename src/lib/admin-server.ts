import "server-only";
import { notFound } from "next/navigation";
import { adminConfigured, currentAdmin } from "@/lib/admin";
import { HttpError } from "@/lib/server";

/** Admin pages 404 when the key is unset, so nothing says admin exists. */
export function requireAdminConfigured() {
  if (!adminConfigured()) notFound();
}

export async function requireAdminPage() {
  requireAdminConfigured();
  if (!(await currentAdmin())) return false;
  return true;
}

/** Admin API: 404 when unset, 401 when signed out. */
export async function adminOr401() {
  if (!adminConfigured()) throw new HttpError(404, "Not found");
  if (!(await currentAdmin())) throw new HttpError(401, "Sign in to review feedback");
}
