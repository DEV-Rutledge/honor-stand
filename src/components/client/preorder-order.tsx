"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/money";

export function PreorderOrderActions({
  token,
  status,
  balanceDue,
}: {
  token: string;
  status: string;
  balanceDue: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function act(body: unknown) {
    setError(null);
    const res = await fetch(`/api/p/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Something went wrong");
      return;
    }
    if (data.url) window.location.href = data.url;
    else window.location.reload();
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {status === "expired" && (
        <Button className="h-14 text-lg" type="button" onClick={() => act({ action: "retry" })}>
          Try again
        </Button>
      )}
      {balanceDue && (
        <Button className="h-14 text-lg" type="button" onClick={() => act({ action: "pay_balance" })}>
          Pay balance
        </Button>
      )}
      {(status === "reserved" || status === "paid_after_release") && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ action: "cancel", reason });
          }}
        >
          <label className="text-sm font-medium" htmlFor="cancel-reason">
            Ask to cancel
          </label>
          <input
            id="cancel-reason"
            className="min-h-11 rounded-md border px-3"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Optional reason"
          />
          <Button type="submit" variant="outline">
            Ask to cancel
          </Button>
        </form>
      )}
    </div>
  );
}

export function BalanceLine({ cents }: { cents: number }) {
  return <p>Balance due {formatCents(cents)}</p>;
}
