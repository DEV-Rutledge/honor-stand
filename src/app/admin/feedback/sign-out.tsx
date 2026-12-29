"use client";

import { useRouter } from "next/navigation";
import { call } from "@/components/client/api";
import { Button } from "@/components/ui/button";

export function AdminSignOut() {
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="outline"
      onClick={async () => {
        await call("/api/admin/signout", "POST");
        router.push("/admin");
        router.refresh();
      }}
    >
      Sign out
    </Button>
  );
}
