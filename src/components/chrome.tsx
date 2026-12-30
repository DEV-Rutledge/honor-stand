import Link from "next/link";
import { FeedbackMascot } from "@/components/client/feedback-mascot";
import { SupportMail } from "@/components/support-mail";
import { BRAND_DEFAULTS } from "@/lib/brand-defaults";

const farmOwner = !BRAND_DEFAULTS.ownerAppKeepsCurrentLook;

export function PublicHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header>
      <div className="band-dark px-5 py-8 md:py-12">
        <div className="mx-auto max-w-3xl">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-sm font-medium text-lavender"
          >
            Honor Stand
          </Link>
          {children}
        </div>
      </div>
      <div className="prism-rule" />
    </header>
  );
}

export function OwnerSigninHeader({ children }: { children?: React.ReactNode }) {
  if (!farmOwner) return <PublicHeader>{children}</PublicHeader>;
  return (
    <header>
      <div className="owner-header px-5 py-8 md:py-12">
        <div className="mx-auto max-w-3xl">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4"
          >
            Honor Stand
          </Link>
          {children}
        </div>
      </div>
      <div className="owner-stripe" />
    </header>
  );
}

function FooterLinks() {
  return (
    <>
      Free and open source. Built by Ryan at{" "}
      <a className="underline underline-offset-4" href="https://rutledgelogic.com">
        Rutledge Logic
      </a>
      .{" "}
      <a
        className="underline underline-offset-4"
        href="https://github.com/DEV-Rutledge/honor-stand"
      >
        Source on GitHub
      </a>
      .{" "}
      <Link className="underline underline-offset-4" href="/privacy">
        Privacy
      </Link>
      . Need help with Honor Stand? Email <SupportMail />.
    </>
  );
}

export function Footer({ tone = "prism" }: { tone?: "prism" | "farm" }) {
  if (tone === "farm") {
    return (
      <footer className="owner-footer mt-auto px-5 py-8 print:hidden">
        <div className="mx-auto max-w-3xl text-sm">
          <FooterLinks />
        </div>
      </footer>
    );
  }
  return (
    <footer className="band-dark mt-auto px-5 py-8 print:hidden">
      <div className="mx-auto max-w-3xl text-sm text-muted-foreground">
        <FooterLinks />
      </div>
    </footer>
  );
}

const TABS = [
  { href: "/manage", label: "Sales" },
  { href: "/manage/products", label: "Products" },
  { href: "/manage/payments", label: "Payments" },
  { href: "/manage/print", label: "Print" },
  { href: "/manage/branding", label: "Branding" },
  { href: "/manage/settings", label: "Settings" },
] as const;

const PREORDER_TAB = { href: "/manage/preorders", label: "Preorders" } as const;

export function OwnerShell({
  standName,
  slug,
  active,
  showPreorders = false,
  children,
}: {
  standName: string;
  slug: string;
  active: (typeof TABS)[number]["href"] | "/manage/setup" | "/manage/preorders";
  showPreorders?: boolean;
  children: React.ReactNode;
}) {
  const tabs = showPreorders
    ? [TABS[0], TABS[1], TABS[2], PREORDER_TAB, TABS[3], TABS[4], TABS[5]]
    : [...TABS];
  return (
    <>
      <header className="print:hidden">
        {farmOwner ? (
          <>
            <div className="owner-header px-5 pt-5 pb-3">
              <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <p className="text-sm">Honor Stand</p>
                  <p className="truncate text-xl font-semibold">{standName}</p>
                </div>
                <a
                  className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                  href={`/s/${slug}`}
                >
                  View stand page
                </a>
              </div>
            </div>
            <div className="owner-stripe" data-testid="owner-accent" />
          </>
        ) : (
          <>
            <div className="band-dark px-5 pt-5 pb-3">
              <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Honor Stand</p>
                  <p className="truncate text-xl font-semibold">{standName}</p>
                </div>
                <a
                  className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                  href={`/s/${slug}`}
                >
                  View stand page
                </a>
              </div>
            </div>
            <div className="prism-rule" />
          </>
        )}
        <nav aria-label="Manage" className="border-b bg-card">
          <ul className="mx-auto flex max-w-3xl overflow-x-auto">
            {tabs.map((t) => (
              <li key={t.href} className="shrink-0">
                <Link
                  href={t.href}
                  aria-current={active === t.href ? "page" : undefined}
                  className={`flex min-h-11 items-center justify-center px-3 text-sm font-medium whitespace-nowrap ${
                    active === t.href
                      ? "border-b-2 border-primary text-primary"
                      : "text-muted-foreground"
                  }`}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 pb-[calc(7.5rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
      <FeedbackMascot />
      <Footer tone={farmOwner ? "farm" : "prism"} />
      <div
        className="print:hidden"
        style={{ height: "calc(5.5rem + env(safe-area-inset-bottom))" }}
        aria-hidden
      />
    </>
  );
}

export const card = "rounded-lg border bg-card p-4 text-card-foreground";
const inputBase =
  "block min-h-11 rounded-md border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-ring";
export const input = `${inputBase} w-full`;
/** For short number boxes (copies, stock): pass the width yourself. */
export const smallInput = inputBase;
export const label = "mb-1 block text-sm font-medium";
