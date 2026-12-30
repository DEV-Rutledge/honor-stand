"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { card } from "@/components/chrome";
import { SupportMail } from "@/components/support-mail";
import { Button } from "@/components/ui/button";

export type StripeUiStatus = {
  configured: boolean;
  connected: boolean;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  cardOffered: boolean;
  cardReady: boolean;
};

export function StripeConnect({
  initial,
  cardToggle,
  returnTo = "payments",
  hideDisconnect = false,
  initialError = null,
}: {
  initial: StripeUiStatus;
  cardToggle: boolean;
  returnTo?: "payments" | "setup";
  hideDisconnect?: boolean;
  initialError?: string | null;
}) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);

  if (!s.configured) return null;

  async function go(body: unknown) {
    setBusy(true);
    setError(null);
    const payload =
      body && typeof body === "object" && "action" in body && body.action === "connect"
        ? { ...body, returnTo }
        : body;
    const r = await call<StripeUiStatus & { url?: string }>("/api/manage/stripe", "POST", payload);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.data.url) {
      window.location.assign(r.data.url);
      return;
    }
    setS(r.data);
    router.refresh();
  }

  const status = !s.connected
    ? "Card payments are off. Connect Stripe so buyers can pay by card, Apple Pay or Google Pay. Money goes to your own Stripe account."
    : s.chargesEnabled
      ? s.cardReady
        ? "Card payments are on. Buyers can pay by card or wallet, and those invoices mark themselves Received."
        : "Stripe is connected, but card payments are turned off for this stand."
      : "Finish setting up Stripe. Card payments turn on when Stripe says your account can take charges.";

  return (
    <section className={`${card} flex flex-col gap-3`} aria-labelledby="stripe-heading">
      <h2 id="stripe-heading" className="text-xl font-semibold">
        Card, Apple Pay and Google Pay
      </h2>
      <p className="text-muted-foreground">{status}</p>
      <p className="text-sm text-muted-foreground">
        Honor Stand never holds the money and takes no fee. Stripe charges its usual card fee to
        your account.
      </p>
      {!s.connected && (
        <Button
          size="lg"
          className="h-14 self-start text-base"
          disabled={busy}
          onClick={() => go({ action: "connect" })}
        >
          Connect Stripe
        </Button>
      )}
      {s.connected && !s.chargesEnabled && (
        <Button
          size="lg"
          className="h-14 self-start text-base"
          disabled={busy}
          onClick={() => go({ action: "connect" })}
        >
          Finish setting up Stripe
        </Button>
      )}
      {s.connected && s.chargesEnabled && cardToggle && (
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={s.cardOffered}
            disabled={busy}
            onChange={(e) => go({ action: "card", offered: e.target.checked })}
          />
          Offer card payments on this stand
        </label>
      )}
      {s.connected && !hideDisconnect && (
        <Button
          variant="outline"
          className="self-start"
          disabled={busy}
          onClick={() => go({ action: "disconnect" })}
        >
          Disconnect Stripe
        </Button>
      )}
      {error && (
        <div className="flex flex-col gap-1">
          <p role="alert" className="font-medium text-[#8a1c14]">
            {error}
          </p>
          <p className="text-sm">
            Contact support: <SupportMail />
          </p>
        </div>
      )}
    </section>
  );
}
