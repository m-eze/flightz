"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { bookingState, FlightLine, Loading, Notice, Page, Tag, TRIP_NAMES, type FlightLineInfo } from "@/components/Page";
import { dayLabel, lagosDay, naira } from "@/lib/trip";

interface BookingItem {
  id: string; bookingReference: string; passengerName: string; passengers: number;
  totalPrice: number; status: string; paymentStatus: string; tripType: string; createdAt: string;
  legs: { legType: string; legOrder: number; flight: FlightLineInfo }[];
  flight: FlightLineInfo | null;
}

export default function DashboardPage() {
  const [typed, setTyped] = useState("");
  const [ref, setRef] = useState("");
  const [found, setFound] = useState<{ ref: string; bookings: BookingItem[]; error: string } | null>(null);
  const loading = found?.ref !== ref;

  useEffect(() => {
    let stale = false;
    const done = (bookings: BookingItem[], error = "") => { if (!stale) setFound({ ref, bookings, error }); };
    fetch(ref ? `/api/bookings?ref=${encodeURIComponent(ref)}` : "/api/bookings")
      .then((r) => r.json())
      // A reference search answers with one booking, or "Booking not found".
      .then((data) => done(Array.isArray(data) ? data : data.id ? [data] : [], ref && data.error === "Booking not found" ? "" : data.error))
      .catch(() => done([], "We couldn't load your bookings. Reload the page to try again."));
    return () => { stale = true; };
  }, [ref]);

  return (
    <Page title="My bookings" sub="Trips you booked on NFlightz.">
      <form className="acts" onSubmit={(e) => { e.preventDefault(); setRef(typed.trim()); }}>
        <input className="field wide" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Booking reference" placeholder="Reference, like NFL-ABC123" />
        <button type="submit" className="bk">Find booking</button>
        {ref && <button type="button" className="bk quiet" onClick={() => { setTyped(""); setRef(""); }}>Show all</button>}
      </form>

      {loading ? <Loading what="bookings" />
        : found.error ? <Notice tone="bad">{found.error}</Notice>
        : !found.bookings.length ? (
          <div className="empty">
            <h2>{ref ? "No booking with that reference" : "No bookings yet"}</h2>
            <p>{ref ? "Check the reference and try again." : "If you booked on an airline's website, the airline has your booking. It won't show up here."}</p>
            <Link className="bk" href="/">Search flights</Link>
          </div>
        ) : found.bookings.map((b) => {
          const state = bookingState(b);
          return (
            <article key={b.id} className="panel" aria-label={`Booking ${b.bookingReference}`}>
              <div className="topline">
                <span><b>{b.bookingReference}</b><Tag tone={state.tone}>{state.label}</Tag><span className="meta">{TRIP_NAMES[b.tripType] ?? b.tripType}</span></span>
                <b className="num">{naira(b.totalPrice)}</b>
              </div>
              {b.legs?.length ? b.legs.map((l, i) => <FlightLine key={i} flight={l.flight} leg={b.legs.length > 1 ? l.legType : undefined} />) : b.flight && <FlightLine flight={b.flight} />}
              <div className="topline">
                <span className="meta">{b.passengerName}, {b.passengers} traveller{b.passengers > 1 ? "s" : ""}. Booked {dayLabel(lagosDay(b.createdAt))}</span>
                <Link className="bk quiet" href={`/dashboard/${b.id}`} aria-label={`View booking ${b.bookingReference}`}>View booking</Link>
              </div>
            </article>
          );
        })}
    </Page>
  );
}
