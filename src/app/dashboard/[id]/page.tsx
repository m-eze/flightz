"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { bookingState, FlightLine, Loading, Notice, Page, Tag, TRIP_NAMES, type FlightLineInfo } from "@/components/Page";
import { dayLabel, lagosDay, naira } from "@/lib/trip";

type BookingDetail = {
  id: string; bookingReference: string; passengerName: string;
  passengerEmail: string; passengerPhone: string | null; passengers: number;
  totalPrice: number; status: string; paymentStatus: string;
  tripType: string; createdAt: string;
  legs: { legType: string; legOrder: number; flight: FlightLineInfo & { price?: number } }[];
};

export default function BookingDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/bookings");
        const data = await res.json();
        if (data.error) { setError(data.error); return; }
        const found = Array.isArray(data) ? data.find((b: BookingDetail) => b.id === id) : null;
        if (found) setBooking(found); else setError("Booking not found");
      } catch { setError("We couldn't load this booking. Try again."); }
      finally { setLoading(false); }
    })();
  }, [id]);

  const handleCancel = async () => {
    if (!confirm("Cancel this booking?")) return;
    setCancelling(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "cancel" }),
      });
      const data = await res.json();
      if (data.error) setError(data.error);
      else setBooking((p) => p ? { ...p, status: "cancelled" } : p);
    } catch { setError("We couldn't cancel it. Try again."); }
    finally { setCancelling(false); }
  };

  const back = <Link className="bk quiet" href="/dashboard">All bookings</Link>;
  if (loading) return <Page title="Booking"><Loading what="booking" /></Page>;
  if (!booking) return <Page title="Booking"><Notice tone="bad">{error || "Booking not found"}</Notice><div className="acts">{back}</div></Page>;

  const state = bookingState(booking);
  const facts: [string, string | number][] = [
    ["Name", booking.passengerName], ["Email", booking.passengerEmail],
    ...(booking.passengerPhone ? [["Phone", booking.passengerPhone] as [string, string]] : []),
    ["Travellers", booking.passengers], ["Trip", TRIP_NAMES[booking.tripType] ?? booking.tripType], ["Booked", dayLabel(lagosDay(booking.createdAt))],
  ];
  return (
    <Page title={booking.bookingReference} sub={booking.status === "cancelled" ? "This booking is cancelled." : state.label === "Paid" ? "Your booking is confirmed." : "This booking hasn't been paid for."}>
      {error && <Notice tone="bad">{error}</Notice>}
      <section className="panel">
        <h2>Flights</h2>
        {booking.legs.map((l, i) => <FlightLine key={i} flight={l.flight} leg={booking.legs.length > 1 ? l.legType : undefined} end={l.flight.price != null && <><br /><b>{naira(l.flight.price * booking.passengers)}</b></>} />)}
      </section>
      <section className="panel">
        <h2>Traveller</h2>
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </section>
      <section className="panel">
        <div className="topline"><h2>Total {naira(booking.totalPrice)}</h2><Tag tone={state.tone}>{state.label}</Tag></div>
        <div className="acts">
          {back}
          {booking.status !== "cancelled" && <button type="button" className="bk quiet danger" onClick={handleCancel} disabled={cancelling}>{cancelling ? "Cancelling" : "Cancel booking"}</button>}
        </div>
      </section>
    </Page>
  );
}
