"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { Button } from "@/components/ui/button";

type Status = "open" | "buyer_paid" | "received" | "not_received" | "cancelled";

/** One-tap settle after the owner checks their payment app. */
export function InvoiceActions({
  id,
  number,
  status,
}: {
  id: string;
  number: number;
  status: Status;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (status === "cancelled") return null;

  async function set(next: "received" | "not_received" | "buyer_paid") {
    setBusy(true);
    const r = await call(`/api/manage/invoices/${id}`, "PATCH", { status: next });
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(r.error);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== "received" && (
        <Button
          size="default"
          disabled={busy}
          onClick={() => set("received")}
          aria-label={`Mark invoice ${number} received`}
        >
          Received
        </Button>
      )}
      {status !== "not_received" && (
        <Button
          size="default"
          variant="outline"
          disabled={busy}
          onClick={() => set("not_received")}
          aria-label={`Mark invoice ${number} not received`}
        >
          Not received
        </Button>
      )}
      {(status === "received" || status === "not_received") && (
        <Button
          size="default"
          variant="ghost"
          disabled={busy}
          onClick={() => set("buyer_paid")}
          aria-label={`Undo invoice ${number}`}
        >
          Undo
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
    </div>
  );
}
