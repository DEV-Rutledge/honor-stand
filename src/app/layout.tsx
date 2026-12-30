import type { Metadata, Viewport } from "next";
import "@fontsource-variable/space-grotesk";
import "@fontsource/karla/latin-700.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://honorstand.rutledgelogic.com"),
  title: "Honor Stand",
  description:
    "A free checkout for honor stands. Start a stand and sign in with your owner card. Buyers scan a QR sign and pay by card, Apple Pay, Google Pay or Link on your own Stripe account, or with cash or Venmo. The money goes straight to you. Honor Stand never holds it and takes no cut.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#232326",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
