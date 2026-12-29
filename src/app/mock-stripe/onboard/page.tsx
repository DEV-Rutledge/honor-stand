import { notFound, redirect } from "next/navigation";
import { stripeMockEnabled } from "@/lib/stripe";
import { mockCompleteOnboarding } from "@/lib/stripe-mock";

export const dynamic = "force-dynamic";

/** Test-only stand-in for Stripe-hosted onboarding. Never enabled outside e2e mock mode. */
export default async function MockOnboard({
  searchParams,
}: {
  searchParams: Promise<{ account?: string; return?: string }>;
}) {
  if (!stripeMockEnabled()) notFound();
  const q = await searchParams;
  if (!q.account || !q.return) notFound();

  async function complete() {
    "use server";
    if (!stripeMockEnabled() || !q.account || !q.return) return;
    mockCompleteOnboarding(q.account);
    redirect(q.return);
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-10">
      <h1 className="text-2xl font-semibold">Test Stripe onboarding</h1>
      <p>This page stands in for Stripe while automated tests run. No real account is created.</p>
      <form action={complete}>
        <button
          className="h-14 rounded-lg bg-primary px-6 text-lg font-semibold text-primary-foreground"
          type="submit"
        >
          Complete test onboarding
        </button>
      </form>
    </main>
  );
}
