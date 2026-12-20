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
    "They see today's prices, add what they took, and pay with Venmo, Cash App, PayPal, Square or cash. The total is filled in for them.",
  ],
  [
    "You see every sale",
    "Each checkout is a numbered invoice with the items. Check off payments as they land, and spot the ones that didn't.",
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
          Free. No app for buyers to install, no monthly fee, no account for you to set up. Payments
          go straight to your own Venmo, Cash App, PayPal or Square.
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
