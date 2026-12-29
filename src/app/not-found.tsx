import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";

export const metadata: Metadata = { title: "Page not found | NFlightz" };

export default function NotFound() {
  return (
    <Page title="We can't find that page" sub="The link might be old, or there's a typo in the address.">
      <div className="empty">
        <h2>Try a search instead</h2>
        <p>Pick two cities and a date and we&apos;ll show you what&apos;s flying.</p>
        <Link href="/#search" className="bk">Search flights</Link>
      </div>
    </Page>
  );
}
