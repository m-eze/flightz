"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { DealTerms } from "@/components/Deals";
import type { Deal } from "@/lib/deals";
import { clock, dayLabel, lagosDay, naira } from "@/lib/trip";
import { googleUrl, shortName, type Flight } from "@/lib/search";
import { shownFare } from "@/lib/fares";
import { count } from "@/lib/count";
import { cityName } from "@/lib/nigeria";

/** Last stop before the airline's own site: what will be filled in, and what to look for. */
export default function HandOff({ flight: f, deals, pax, next, onClose }: {
  flight: Flight; deals: Deal[]; pax: number; next: { label: string; go: () => void } | null; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);

  const fare = shownFare(f), google = !f.airlineUrl;
  const site = google ? "Google Flights" : shortName(f.airline.name);
  const full = f.airlineOpens === "results";
  const rows: [string, ReactNode][] = [
    ...(google || full ? [] : [["Trip", "One way"]] as [string, string][]),
    ...(google || full ? [] : [["Date", dayLabel(lagosDay(f.departureTime), { weekday: "short", day: "numeric", month: "short", year: "numeric" })]] as [string, string][]),
    ["Flight", `${f.flightNumber}, ${clock(f.departureTime)}`],
    ["Travellers", String(pax)],
    ...(fare?.cabin ? [["Seat", fare.cabin]] as [string, string][] : []),
    [pax > 1 ? "Expect to pay for all" : "Expect to pay", fare ? <>{naira(fare.price * pax)}{!fare.confirmed && <small>Google estimate, may differ</small>}</> : "Not known yet"],
  ];

  const route = `${f.origin.code}-${f.destination.code}`;
  const opened = () => {
    count({ kind: "click", from: f.origin.code, to: f.destination.code, airline: google ? null : { name: f.airline.name, iata: f.airline.iata } });
    for (const d of deals) count({ kind: "deal_click", deal: d.id, route });
  };

  return (
    <dialog ref={ref} className="ask" aria-labelledby="ask-title" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="hd">
        <h2 id="ask-title">Next stop: {site}</h2>
        <p>{cityName(f.origin.code)} to {cityName(f.destination.code)}</p>
      </div>
      <div className="bd">
        <p>{google ? "This airline has no booking page we can open, so we'll take you to Google Flights. Look for:"
          : full ? "Their site opens on this day's flights. Look for:"
          : f.airlineOpens === "route" ? "Their site opens on a search form with your cities filled in. Choose the rest yourself:"
          : `Their site opens on the home page. Search ${cityName(f.origin.code)} to ${cityName(f.destination.code)} with:`}</p>
        <dl className="num">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {deals.length > 0 && (
          <div className="offers">
            <p className="meta">{deals.length > 1 ? "Offers" : "Offer"} from {shortName(f.airline.name)}, not taken off the fare above.</p>
            {deals.map((d) => <DealTerms key={d.id} deal={d} route={route} />)}
          </div>
        )}
        <a className="out" href={f.airlineUrl || googleUrl(f)} target="_blank" rel="noopener noreferrer" onClick={opened} onAuxClick={(e) => { if (e.button === 1) opened(); }}>Open {google ? "Google Flights" : `${site}'s site`}</a>
        {next && <button type="button" className="bk quiet next" onClick={next.go}>{next.label}</button>}
        <button type="button" className="x" onClick={() => ref.current?.close()}>Back to flights</button>
      </div>
    </dialog>
  );
}
