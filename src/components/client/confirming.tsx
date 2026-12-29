"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** After Stripe returns, refresh a few times so a late webhook still shows Paid. */
export function ConfirmingPayment() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      router.refresh();
      if (n >= 8) clearInterval(t);
    }, 1500);
    return () => clearInterval(t);
  }, [router]);
  return (
    <p role="status" className="text-lg font-medium" data-testid="confirming">
      Confirming your payment…
    </p>
  );
}
