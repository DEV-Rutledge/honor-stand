import type { Metadata } from "next";
import { requireAdminConfigured } from "@/lib/admin-server";

export const metadata: Metadata = {
  title: "Admin · Honor Stand",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  requireAdminConfigured();
  return children;
}
