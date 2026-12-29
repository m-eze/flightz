import type { Metadata } from "next";
import { B612_Mono, Rethink_Sans } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import Navbar from "@/components/Navbar";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// Served from our own domain by next/font. latin-ext carries the naira sign.
const sans = Rethink_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-rethink", display: "swap" });
const mono = B612_Mono({ subsets: ["latin"], weight: ["400"], variable: "--font-b612", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL), // where shared links find opengraph-image.png
  openGraph: { siteName: "NFlightz", type: "website", locale: "en_NG" },
  twitter: { card: "summary_large_image" },
  verification: { google: "URceuqZBtgR4NswSBojIXVX9Skouu-8lGuVh6msJYQ8" }, // proves to Google Search Console that the site is ours; public, keep it
  title: "NFlightz — Nigerian domestic flights in one search",
  description: "Compare live fares and departure times across Nigerian airlines, then book on the airline's own website.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const paystackPublicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;

  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">
        <SessionProvider>
          <Navbar />
          {children}
        </SessionProvider>
        {paystackPublicKey && (
          <script
            dangerouslySetInnerHTML={{
              __html: `window.__PAYSTACK_PUBLIC_KEY__ = "${paystackPublicKey}";`,
            }}
          />
        )}
      </body>
    </html>
  );
}