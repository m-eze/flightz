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
        <p>NFlightz is an independent comparison site for Nigerian domestic flights. We aren&apos;t an airline and aren&apos;t affiliated with the airlines shown. Fares are in naira, and the airline sets the final price when you book.</p>
      </div>
    </footer>
  );
}
