"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** After Stripe returns, refresh a few times so a late webhook still shows Paid. */
export function ConfirmingPayment() {
  const router = useRouter();
  const [done, setDone] = useState(false);
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      router.refresh();
      if (n >= 8) {
        clearInterval(t);
        setDone(true);
      }
    }, 1500);
    return () => clearInterval(t);
  }, [router]);
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="text-lg font-medium" data-testid="confirming">
        Confirming your payment…
      </p>
      {done && (
        <p role="status" className="text-base">
          If you paid, you&apos;re all set. The stand will see it shortly.
        </p>
      )}
    </div>
  );
}
