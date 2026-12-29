"use client";

import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** Shown once after a key is made: the owner key as text and as a QR code for signing in on another device. */
export function OwnerCard({
  standId,
  ownerKey,
  standName,
  onDone,
}: {
  standId: string;
  ownerKey: string;
  standName: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const credential = `${standId}.${ownerKey}`;
  const [svg, setSvg] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const link = `${window.location.origin}/manage/signin#k=${encodeURIComponent(credential)}`;
    QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then(setSvg);
  }, [credential]);

  return (
    <section aria-labelledby="owner-card" className="flex flex-col gap-4">
      <div className="rounded-lg border-2 border-primary bg-card p-5 print:border-black">
        <h2 id="owner-card" className="text-2xl font-semibold">
          Owner card: {standName}
        </h2>
        <p className="mt-2">
          This is the only way into your stand. There&apos;s no email or password, and I can&apos;t
          recover it for you. Print this page or take a screenshot and keep it somewhere safe.
        </p>
        <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row">
          <div
            className="size-44 shrink-0 bg-white p-1"
            aria-label="QR code to sign in on another device"
            role="img"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <div className="min-w-0">
            <p className="text-sm font-medium">Owner key</p>
            <p
              className="mt-1 break-all rounded-md bg-muted p-2 font-mono text-sm"
              data-testid="owner-key"
            >
              {credential}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              On another phone, scan the code or paste the key at Honor Stand → &quot;I already have
              a stand&quot;.
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 print:hidden">
        <Button variant="outline" onClick={() => window.print()}>
          Print owner card
        </Button>
        <Button variant="outline" onClick={() => navigator.clipboard?.writeText(credential)}>
          Copy key
        </Button>
      </div>
      <label className="flex min-h-11 items-center gap-3 print:hidden">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
        />
        I saved my owner card
      </label>
      <div className="flex flex-wrap gap-3 print:hidden">
        <Button size="lg" disabled={!saved} onClick={onDone}>
          Continue
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={!saved}
          onClick={() => router.push("/manage/branding")}
        >
          Make it yours (optional)
        </Button>
      </div>
    </section>
  );
}
