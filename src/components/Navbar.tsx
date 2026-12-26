"use client";

import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { ON_SITE_BOOKING } from "@/lib/booking";
import Logo from "@/components/Logo";

export default function Navbar() {
  const { data: session, status } = useSession();
  const user = session?.user as { name?: string | null; email?: string | null; role?: string } | undefined;

  return (
    <nav className={`nf-nav${user ? " in" : ""}`} aria-label="Main">
      <div className="nf-in">
        <Link href="/" aria-label="NFlightz home"><Logo /></Link>
        <div className="links">
          <Link href="/#board" className="wide">Departures</Link>
          <Link href="/#routes" className="wide">Fares</Link>
          {status === "loading" ? <span className="wait" aria-hidden="true" /> : user ? (
            <>
              {ON_SITE_BOOKING && <Link href="/dashboard">My bookings</Link>}
              {user.role === "admin" && <Link href="/admin">Admin</Link>}
              <Link href="/dashboard/profile" className="who">{user.name || user.email?.split("@")[0] || "Profile"}</Link>
              <button type="button" onClick={() => signOut({ callbackUrl: "/" })}>Sign out</button>
            </>
          ) : <Link href="/auth/login" className="pill">Sign in</Link>}
        </div>
      </div>
    </nav>
  );
}
