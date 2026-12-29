import type { Metadata } from "next";
import Link from "next/link";
import { Footer, PublicHeader } from "@/components/chrome";

export const metadata: Metadata = { title: "Privacy · Honor Stand" };

export default function PrivacyPage() {
  return (
    <>
      <PublicHeader>
        <h1 className="mt-3 text-3xl font-semibold">Privacy</h1>
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <div className="flex flex-col gap-4 text-base">
          <p>
            Honor Stand does not create buyer accounts, run analytics, or load third-party scripts
            on buyer pages other than the redirect to Stripe Checkout.
          </p>
          <p>
            A buyer who chooses &quot;Save my card&quot; gets a random HttpOnly cookie. Only its
            hash is stored, mapped to a Stripe Customer on that stand&apos;s connected account.
          </p>
          <p>
            A stand&apos;s products, invoices, logo and sign photo are stored in Honor Stand&apos;s
            database and deleted with the stand.
          </p>
          <h2 className="text-xl font-semibold">Feedback</h2>
          <p>
            Signed-in farmers can tap the feedback button in the owner app to send an idea, a
            problem, or praise. Honor Stand stores the message, those choices, the stand&apos;s
            name, and which owner page it was sent from. Ryan reads every note.
          </p>
          <p>
            Contact details are kept only if the farmer checks the consent box. Feedback never
            includes the owner key, sales, or buyer details. No IP address, user agent, or device id
            is stored with a submission.
          </p>
          <p>
            If a stand is deleted, its feedback is kept for planning without the stand&apos;s name
            or contact details. To ask for a note to be removed, send a new message from the
            feedback button, or use the contact on the Honor Stand site. Ryan can delete a
            submission from the review list.
          </p>
          <p>
            <Link className="font-medium text-primary underline underline-offset-4" href="/">
              Back to Honor Stand
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
