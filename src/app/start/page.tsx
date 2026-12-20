import type { Metadata } from "next";
import { Footer, PublicHeader } from "@/components/chrome";
import { StartForm } from "./start-form";

export const metadata: Metadata = { title: "Start your stand · Honor Stand" };

export default function StartPage() {
  return (
    <>
      <PublicHeader>
        <h1 className="mt-3 text-3xl font-semibold">Start your stand</h1>
        <p className="mt-2 text-muted-foreground">
          One name and you&apos;re in. You&apos;ll add products and payment options next.
        </p>
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <StartForm />
      </main>
      <Footer />
    </>
  );
}
