import Link from "next/link";
import { ON_SITE_BOOKING } from "@/lib/booking";
import { CONTACT_EMAIL } from "@/lib/site";

export default function SiteFooter() {
  return (
    <footer className="nf-foot">
      <div className="nf-in">
        <nav aria-label="Footer">
          <Link href="/#search">Search flights</Link>
          <Link href="/routes">All routes</Link>
          <Link href="/about">How it works</Link>
          <Link href="/privacy">Privacy</Link>
          {CONTACT_EMAIL && <Link href="/about#contact">Contact</Link>}
          {ON_SITE_BOOKING && <Link href="/dashboard">My bookings</Link>}
        </nav>
        <p>NFlightz compares flights within Nigeria. We&apos;re independent and not affiliated with any airline. Prices are in naira, and what you pay is up to the airline when you book.</p>
      </div>
    </footer>
  );
}
