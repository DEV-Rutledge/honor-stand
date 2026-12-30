import Link from "next/link";
import { Footer, PublicHeader } from "@/components/chrome";
import { buttonVariants } from "@/components/ui/button";

const steps = [
  [
    "Add what you sell",
    "Name and price. Change prices any time from your phone; labels never need reprinting.",
  ],
  [
    "Print a sign and labels",
    "Any label sheet size, and a sign with your stand's name, tagline, logo and colors.",
  ],
  [
    "Buyers scan and pay you",
    "They scan the QR sign, see today's prices, and pay by card, Apple Pay, Google Pay or Link on your own Stripe account. Or they pay with Venmo, Cash App, PayPal, Square or cash. The total is filled in for them.",
  ],
  [
    "You see every sale",
    "Each checkout is a numbered invoice. Card payments mark themselves received. Cash and Venmo you check off as they land. The daily tally shows Expected, Received and Short.",
  ],
];

export default function Home() {
  return (
    <>
      <PublicHeader>
        <h1 className="mt-3 text-4xl font-semibold md:text-5xl">
          A checkout for your honor stand.
        </h1>
        <p className="mt-4 max-w-prose text-lg text-muted-foreground">
          Free. Start a stand on your phone and sign in with your owner card. Buyers scan your QR
          sign and pay you. Card, Apple Pay, Google Pay and Link go to your own Stripe account. The
          money goes straight to you. Honor Stand never holds it and takes no cut. No app for buyers
          to install, and no monthly fee.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/start"
            className={`${buttonVariants({ size: "lg" })} text-primary-foreground!`}
          >
            Start your stand
          </Link>
          <Link
            href="/manage/signin"
            className="inline-flex min-h-11 items-center text-lavender underline underline-offset-4"
          >
            I already have a stand
          </Link>
        </div>
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <ol className="grid gap-4 md:grid-cols-2">
          {steps.map(([title, body], i) => (
            <li key={title} className="rounded-lg border bg-card p-4">
              <p className="text-sm text-muted-foreground">Step {i + 1}</p>
              <h2 className="text-xl font-semibold">{title}</h2>
              <p className="mt-1">{body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 max-w-prose text-muted-foreground">
          I&apos;m Ryan. I built this after seeing how many stands run on a cash box and a taped-up
          Venmo code. Want it set up for you, with weatherproof labels?{" "}
          <a
            className="font-medium text-primary underline underline-offset-4"
            href="https://rutledgelogic.com"
          >
            Talk to me
          </a>
          .
        </p>
      </main>
      <Footer />
    </>
  );
}
