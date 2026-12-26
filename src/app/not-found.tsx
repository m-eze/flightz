import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";

export const metadata: Metadata = { title: "Page not found | NFlightz" };

export default function NotFound() {
  return (
    <Page title="We can't find that page" sub="The link may be old, or the address may have a typo.">
      <div className="empty">
        <h2>Looking for a flight?</h2>
        <p>Search fares across Nigerian airlines, then book on the airline&apos;s own website.</p>
        <Link href="/#search" className="bk">Search flights</Link>
      </div>
    </Page>
  );
}
