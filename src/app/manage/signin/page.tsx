import type { Metadata } from "next";
import Link from "next/link";
import { Footer, OwnerSigninHeader } from "@/components/chrome";
import { BRAND_DEFAULTS } from "@/lib/brand-defaults";
import { SigninForm } from "./signin-form";

export const metadata: Metadata = { title: "Sign in · Honor Stand", robots: { index: false } };

export default function SigninPage() {
  return (
    <>
      <OwnerSigninHeader>
        <h1 className="mt-3 text-3xl font-semibold">Manage your stand</h1>
        <p className="mt-2 text-muted-foreground">
          Scan the QR code on your owner card, or paste its key below.
        </p>
      </OwnerSigninHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <SigninForm />
        <p className="mt-8 text-muted-foreground">
          No stand yet?{" "}
          <Link className="font-medium text-primary underline underline-offset-4" href="/start">
            Start one
          </Link>
          .
        </p>
      </main>
      <Footer tone={BRAND_DEFAULTS.ownerAppKeepsCurrentLook ? "prism" : "farm"} />
    </>
  );
}
