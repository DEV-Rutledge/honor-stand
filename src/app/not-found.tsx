import Link from "next/link";
import { Footer, PublicHeader } from "@/components/chrome";

export default function NotFound() {
  return (
    <>
      <PublicHeader>
        <h1 className="mt-3 text-3xl font-semibold">We couldn&apos;t find that stand.</h1>
        <p className="mt-2 text-muted-foreground">Check the QR code or ask the farmer.</p>
        <p className="mt-2 text-muted-foreground">
          For a purchase or payment, contact the farmer who runs the stand.
        </p>
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
        >
          Back to Honor Stand
        </Link>
      </main>
      <Footer />
    </>
  );
}
