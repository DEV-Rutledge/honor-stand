import { notFound, redirect } from "next/navigation";
import { stripeMockEnabled } from "@/lib/stripe";
import { mockGetSession, mockPaySession } from "@/lib/stripe-mock";

export const dynamic = "force-dynamic";

/** Test-only stand-in for hosted Checkout. */
export default async function MockCheckout({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  if (!stripeMockEnabled()) notFound();
  const { session_id } = await searchParams;
  const session = session_id ? mockGetSession(session_id) : undefined;
  if (!session) notFound();

  async function pay() {
    "use server";
    if (!stripeMockEnabled() || !session_id) return;
    const paid = mockPaySession(session_id);
    if (!paid) return;
    redirect(paid.successUrl.replace("{CHECKOUT_SESSION_ID}", paid.id));
  }
  async function cancel() {
    "use server";
    if (!session) return;
    redirect(session.cancelUrl);
  }

  const dollars = ((session.amountTotal ?? 0) / 100).toFixed(2);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-10">
      <h1 className="text-2xl font-semibold">Test Stripe Checkout</h1>
      <p data-testid="mock-checkout-total">Pay ${dollars}</p>
      {session.saveCard && <p>Save card is enabled for this checkout.</p>}
      {session.customerId && <p data-testid="mock-customer">Returning buyer card on file.</p>}
      <form action={pay}>
        <button
          className="h-14 w-full rounded-lg bg-primary px-6 text-lg font-semibold text-primary-foreground"
          type="submit"
        >
          Pay with test card
        </button>
      </form>
      <form action={cancel}>
        <button className="h-14 w-full rounded-lg border px-6 text-lg" type="submit">
          Back
        </button>
      </form>
    </main>
  );
}
