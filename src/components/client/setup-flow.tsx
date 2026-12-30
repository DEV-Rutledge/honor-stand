"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { call } from "./api";
import { PaymentsForm } from "./payments-form";
import { ProductList, type ProductView } from "./product-editor";
import { SignDesigner } from "./sign-designer";
import { StripeConnect, type StripeUiStatus } from "./stripe-connect";
import { card } from "@/components/chrome";
import { FarmerHelpNote } from "@/components/support-mail";
import { Button } from "@/components/ui/button";
import type { Payments } from "@/lib/payments";
import type { SetupProgress, SetupStepId } from "@/lib/setup";
import type { Sign } from "@/lib/sign";

const QUICK = ["Eggs", "Honey", "Jam"] as const;

export function SetupFlow({
  progress,
  products,
  stripe,
  payments,
  cardToggle,
  stripeReturn,
  stripeError = null,
  sign,
  standUrl,
  qrSvg,
  slug,
  hasLogo,
  hasPhoto,
  photoVersion,
  brandBg,
  brandFg,
  brandingSaved,
}: {
  progress: SetupProgress;
  products: ProductView[];
  stripe: StripeUiStatus;
  payments: Payments;
  cardToggle: boolean;
  stripeReturn: boolean;
  stripeError?: string | null;
  sign: Sign;
  standUrl: string;
  qrSvg: string;
  slug: string;
  hasLogo: boolean;
  hasPhoto: boolean;
  photoVersion: string | null;
  brandBg: string;
  brandFg: string;
  brandingSaved: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<SetupStepId | "ready">(progress.current);
  const [quickName, setQuickName] = useState("");
  const ids = progress.steps.map((s) => s.id);
  const index = step === "ready" ? ids.length : Math.max(0, ids.indexOf(step as SetupStepId));
  const shown = step === "ready" ? progress.total : index + 1;

  async function post(body: unknown) {
    setBusy(true);
    setError(null);
    const r = await call<SetupProgress>("/api/manage/setup", "POST", body);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    router.refresh();
    return r.data;
  }

  async function skip(id: SetupStepId) {
    const next = await post({ action: "skip", step: id });
    if (next) setStep(next.current);
  }

  async function continueFrom(id: SetupStepId) {
    const i = ids.indexOf(id);
    const following = ids[i + 1];
    if (!following) {
      await post({ action: "finish" });
      setStep("ready");
      return;
    }
    setStep(following);
  }

  const paySummary = useMemo(() => {
    const bits: string[] = [];
    if (stripe.chargesEnabled) bits.push("Card");
    if (payments.venmo) bits.push("Venmo");
    if (payments.cashapp) bits.push("Cash App");
    if (payments.paypal) bits.push("PayPal");
    if (payments.square) bits.push("Square");
    if (payments.cash) bits.push("Cash");
    return bits.join(" · ") || "Cash";
  }, [payments, stripe.chargesEnabled]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm font-medium text-muted-foreground">
          {step === "ready" ? "Setup complete" : `Step ${shown} of ${progress.total}`}
        </p>
        <div
          className="mt-2 h-3 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.doneCount}
          aria-valuetext={
            step === "ready" ? "Your stand is ready" : `Step ${shown} of ${progress.total}`
          }
        >
          <div
            className="h-full bg-primary"
            style={{ width: `${Math.round((progress.doneCount / progress.total) * 100)}%` }}
          />
        </div>
        <ol className="mt-3 flex flex-col gap-1" aria-label="Setup steps">
          {progress.steps.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 text-left"
                disabled={!s.done && !s.skipped && s.id !== progress.current}
                onClick={() => setStep(s.id)}
              >
                <span aria-hidden>{s.done ? "✓" : s.skipped ? "–" : `${i + 1}.`}</span>
                <span className={s.id === step ? "font-semibold" : ""}>{s.title}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {step === "items" && (
        <section className="flex flex-col gap-4" aria-labelledby="setup-items">
          <h1 id="setup-items" className="text-2xl font-semibold">
            Add what you sell
          </h1>
          <p>Name and price are enough. You can change prices later from your phone.</p>
          <div className="flex flex-wrap gap-2">
            {QUICK.map((name) => (
              <Button
                key={name}
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setQuickName(name)}
              >
                {name}
              </Button>
            ))}
          </div>
          {quickName && (
            <p role="status" className="text-sm">
              Name filled in: {quickName}. Add a price, then tap Add product.
            </p>
          )}
          <ProductList products={products} nameHint={quickName} />
          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              className="h-12"
              disabled={busy || products.filter((p) => p.active).length === 0}
              onClick={() => void continueFrom("items")}
            >
              Continue
            </Button>
            <Button
              variant="outline"
              className="h-12"
              disabled={busy}
              onClick={() => void skip("items")}
            >
              I&apos;ll add items later
            </Button>
          </div>
        </section>
      )}

      {step === "branding" && (
        <section className="flex flex-col gap-4" aria-labelledby="setup-branding">
          <h1 id="setup-branding" className="text-2xl font-semibold">
            Make it yours (optional)
          </h1>
          <p>Add a logo, colors and a tagline on the Branding tab, then come back here.</p>
          <Link
            href="/manage/branding"
            className="inline-flex h-12 items-center rounded-lg bg-primary px-5 font-medium text-primary-foreground"
          >
            Open Branding
          </Link>
          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              className="h-12"
              disabled={busy}
              onClick={() =>
                void (progress.steps.find((s) => s.id === "branding")?.done
                  ? continueFrom("branding")
                  : skip("branding"))
              }
            >
              Continue
            </Button>
            <Button
              variant="outline"
              className="h-12"
              disabled={busy}
              onClick={() => void skip("branding")}
            >
              Skip for now
            </Button>
            <Button variant="ghost" className="h-12" onClick={() => setStep("items")}>
              Back
            </Button>
          </div>
        </section>
      )}

      {step === "pay" && (
        <section className="flex flex-col gap-4" aria-labelledby="setup-pay">
          <h1 id="setup-pay" className="text-2xl font-semibold">
            Choose how buyers pay you
          </h1>
          {stripe.configured && (
            <div className={`${card} flex flex-col gap-3`}>
              <h2 className="text-xl font-semibold">
                Take card, Apple Pay and Google Pay with Stripe
              </h2>
              <p>
                Stripe is a payment company that handles card payments. You get{" "}
                <strong>your own Stripe account</strong>, in your name. Honor Stand never holds your
                money and takes no fee. Card payments go straight to your Stripe account, and Stripe
                pays out to your bank. Stripe charges its usual card processing fee.
              </p>
              <p>
                <strong>What Stripe will ask for:</strong> your email, your name or business name,
                your bank account for payouts, and some identity details (such as date of birth and
                the last digits of your SSN) so it can verify you. Have your bank details handy.
              </p>
              <p>
                <strong>How long it takes:</strong> usually about 5 to 10 minutes.
              </p>
              <p>
                <strong>If you stop partway:</strong> nothing is lost. Come back here and tap{" "}
                <strong>Finish setting up Stripe</strong> to pick up where you left off. Until
                Stripe says your account can take payments, buyers can still pay with cash or Venmo.
              </p>
              {stripeReturn && stripe.chargesEnabled && (
                <p role="status" className="font-medium">
                  ✓ Card payments are on
                </p>
              )}
              {stripeReturn && !stripe.chargesEnabled && (
                <p role="status" className="font-medium">
                  Stripe still needs a few details
                </p>
              )}
              <StripeConnect
                initial={stripe}
                cardToggle={cardToggle}
                returnTo="setup"
                hideDisconnect
                initialError={stripeError}
              />
            </div>
          )}
          <PaymentsForm initial={payments} compact />
          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              className="h-12"
              disabled={busy}
              onClick={() => void continueFrom("pay")}
            >
              Continue
            </Button>
            <Button
              variant="outline"
              className="h-12"
              disabled={busy}
              onClick={async () => {
                await post({ action: "cashOnly" });
                await skip("pay");
              }}
            >
              Cash only for now
            </Button>
          </div>
        </section>
      )}

      {step === "print" && (
        <section className="flex flex-col gap-4" aria-labelledby="setup-print">
          <h1 id="setup-print" className="text-2xl font-semibold">
            Print your QR sign
          </h1>
          <p>Buyers scan this code to see today&apos;s prices and pay you.</p>
          <SignDesigner
            slug={slug}
            standUrl={standUrl}
            qrSvg={qrSvg}
            initial={sign}
            hasLogo={hasLogo}
            hasPhoto={hasPhoto}
            photoVersion={photoVersion}
            payments={payments}
            brandBg={brandBg}
            brandFg={brandFg}
            brandingSaved={brandingSaved}
          />
          <div className="flex flex-wrap gap-3 print:hidden">
            <Button
              variant="outline"
              className="h-12"
              onClick={() => {
                const blob = new Blob([qrSvg], { type: "image/svg+xml" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `${slug}-qr.svg`;
                a.click();
                URL.revokeObjectURL(a.href);
                void post({ action: "printed" });
              }}
            >
              Download QR
            </Button>
            <Link
              className="inline-flex min-h-12 items-center text-primary underline underline-offset-4"
              href="/manage/print"
            >
              Item labels
            </Link>
            <Link
              className="inline-flex min-h-12 items-center text-primary underline underline-offset-4"
              href="/manage/print?tab=kit"
            >
              Print the full sign & QR kit
            </Link>
          </div>
          <div className="flex flex-wrap gap-3 print:hidden">
            <Button
              size="lg"
              className="h-12"
              disabled={busy}
              onClick={async () => {
                window.print();
                await post({ action: "printed" });
                await continueFrom("print");
              }}
            >
              Print sign
            </Button>
            <Button
              variant="outline"
              className="h-12"
              disabled={busy}
              onClick={() => void skip("print")}
            >
              I&apos;ll print later
            </Button>
            <Button variant="ghost" className="h-12" onClick={() => setStep("pay")}>
              Back
            </Button>
          </div>
        </section>
      )}

      {step === "ready" && (
        <section className="flex flex-col gap-4" aria-labelledby="setup-ready">
          <h1 id="setup-ready" className="text-2xl font-semibold">
            Your stand is ready.
          </h1>
          <ul className="flex flex-col gap-2">
            <li>✓ Items listed ({products.filter((p) => p.active).length})</li>
            <li>✓ How buyers can pay: {paySummary}</li>
            <li>{progress.record.printedAt ? "✓" : "–"} QR sign printed</li>
            <li>
              {progress.steps.find((s) => s.id === "branding")?.done ? "✓" : "–"} Branding set
            </li>
          </ul>
          <div
            className="size-44 bg-white p-1"
            role="img"
            aria-label="Stand QR code"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <p className="break-all">{standUrl}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="h-12"
              onClick={() => navigator.clipboard?.writeText(standUrl)}
            >
              Copy link
            </Button>
            <Link
              className="inline-flex min-h-12 items-center font-medium text-primary underline underline-offset-4"
              href={`/s/${slug}`}
            >
              View my stand page
            </Link>
            <Link
              className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-5 font-medium text-primary-foreground"
              href={`/s/${slug}/test`}
            >
              Try a test sale
            </Link>
            <Link
              className="inline-flex min-h-12 items-center font-medium text-primary underline underline-offset-4"
              href="/manage"
            >
              Share today&apos;s stand
            </Link>
          </div>
          {progress.steps.some((s) => s.skipped) && (
            <div>
              <h2 className="text-lg font-semibold">Skipped for now</h2>
              <ul className="mt-2 flex flex-col gap-1">
                {progress.steps
                  .filter((s) => s.skipped)
                  .map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        className="min-h-11 text-primary underline underline-offset-4"
                        onClick={() => setStep(s.id)}
                      >
                        Finish: {s.title}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <Button
            size="lg"
            className="h-12 self-start"
            onClick={async () => {
              await post({ action: "finish" });
              router.push("/manage");
            }}
          >
            Go to my sales
          </Button>
        </section>
      )}

      {step !== "items" && step !== "print" && step !== "ready" && (
        <Button
          variant="ghost"
          className="h-12 self-start"
          onClick={() => setStep(ids[Math.max(0, index - 1)]!)}
        >
          Back
        </Button>
      )}
      {step === "items" && (
        <p className="text-sm text-muted-foreground">
          Your stand is created. Next, add what you sell.
        </p>
      )}
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
      <FarmerHelpNote className="text-sm text-muted-foreground" />
    </div>
  );
}
