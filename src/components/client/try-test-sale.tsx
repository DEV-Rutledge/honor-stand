import Link from "next/link";
import { testSalePath } from "@/lib/test-sale";

/** One tap from the owner app into this stand's test checkout. */
export function TryTestSale({ slug }: { slug: string }) {
  return (
    <Link
      href={testSalePath(slug)}
      className="inline-flex h-14 w-full items-center justify-center rounded-lg bg-primary px-5 text-base font-medium text-primary-foreground sm:w-auto"
    >
      Try a test sale
    </Link>
  );
}
