import Link from "next/link";
import { ON_SITE_BOOKING } from "@/lib/booking";

export default function SiteFooter() {
  return (
    <footer className="nf-foot">
      <div className="nf-in">
        <p>NFlightz. Nigerian domestic flights.</p>
        <nav aria-label="Footer">
          <Link href="/#search">Search flights</Link>
          <Link href="/routes">All routes</Link>
          {ON_SITE_BOOKING && <Link href="/dashboard">My bookings</Link>}
        </nav>
        <p>Fares in naira. The airline sets the final price when you book.</p>
      </div>
    </footer>
  );
}
